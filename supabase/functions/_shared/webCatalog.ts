// Turns a web product someone opened (shopping_product_details) plus its
// verified store page into a catalog item, held to the same bar as scraped
// items: a supported store's own page, US dollars, real photos, adult only,
// and department/category tags. Pure: the nightly Edge Function does the I/O.
import { finderRetailerUrl } from './finderRetailerPolicy.ts';
import type { ShoppingProductDetails, ProductOffer } from './shoppingProductDetails.ts';

export const CLOTHING_CATEGORIES = ['tops', 'shirts', 'hoodies', 'trousers', 'jeans', 'jackets', 'coats', 'outerwear', 'dresses', 'skirts', 'jumpsuits', 'sets'] as const;
export const FOOTWEAR_TYPES = ['sneaker', 'boot', 'sandal', 'heel', 'flat', 'wedge', 'pump', 'loafer', 'slipper', 'clog'] as const;
const MIN_PHOTOS = 2;
const MAX_PHOTOS = 12;

export interface WebCatalogTags {
  department: 'men' | 'women';
  kind: 'clothing' | 'footwear' | 'accessories';
  category: string;
  footwearType?: string;
  color?: string;
}

/** The verified store page, as read by readFinderProduct. */
export interface StorePage {
  title: string; brand: string; url: string; image: string; description: string;
  priceNumeric: number; currency: string;
  enrichedData: { images: string[] };
  finder: { retailer: string };
}

export type WebCatalogItem = Record<string, unknown> & { id: string; catalog: Record<string, unknown> };
export type BuildResult = { ok: true; item: WebCatalogItem } | { ok: false; reason: string };

const KIDS = /\b(kids?|toddlers?|babies|baby|infants?|children|boys?|girls?|youth|big kids?|little kids?|grade school|gs|td|ps)\b/i;

/** Offers whose store page we can read and verify, cheapest total first. */
export function readableOffers(details: Pick<ShoppingProductDetails, 'offers'>): ProductOffer[] {
  return [...details.offers]
    .filter(offer => Boolean(finderRetailerUrl(offer.link)))
    .sort((a, b) => (a.totalNumeric ?? Infinity) - (b.totalNumeric ?? Infinity));
}

/** Validate Gemini's tags; anything outside the catalog's vocabulary is rejected. */
export function parseWebCatalogTags(raw: unknown): WebCatalogTags | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const text = (key: string) => (typeof value[key] === 'string' ? (value[key] as string).trim().toLowerCase() : '');
  const department = text('department');
  const kind = text('kind');
  if (department !== 'men' && department !== 'women') return null;
  const color = typeof value.color === 'string' && value.color.trim() ? value.color.trim().slice(0, 40) : undefined;
  if (kind === 'footwear') {
    const footwearType = text('footwearType');
    if (!(FOOTWEAR_TYPES as readonly string[]).includes(footwearType)) return null;
    return { department, kind, category: 'footwear', footwearType, ...(color ? { color } : {}) };
  }
  if (kind === 'accessories') return { department, kind, category: 'accessories', ...(color ? { color } : {}) };
  if (kind === 'clothing') {
    const category = text('category');
    if (!(CLOTHING_CATEGORIES as readonly string[]).includes(category)) return null;
    return { department, kind, category, ...(color ? { color } : {}) };
  }
  return null;
}

/** Stable catalog id for a cache key ("<productid>" or "<productid>~<colour filter>"). */
export function webCatalogId(key: string): string {
  return `apify_web_${key.replace(/[^A-Za-z0-9]/g, '').slice(0, 96)}`;
}

export function buildWebCatalogItem(input: {
  key: string;
  details: Pick<ShoppingProductDetails, 'title' | 'brand'>;
  page: StorePage;
  tags: WebCatalogTags;
  collectedAt: string;
}): BuildResult {
  const { key, details, page, tags, collectedAt } = input;
  if (page.currency !== 'USD') return { ok: false, reason: 'not_usd' };
  if (!(page.priceNumeric > 0) || !Number.isFinite(page.priceNumeric)) return { ok: false, reason: 'no_price' };
  const title = (page.title || details.title || '').trim();
  const brand = (page.brand || details.brand || '').trim();
  if (!title || !brand) return { ok: false, reason: 'no_title_or_brand' };
  let path = '';
  try { path = new URL(page.url).pathname; } catch { return { ok: false, reason: 'bad_url' }; }
  if (!finderRetailerUrl(page.url)) return { ok: false, reason: 'unsupported_store' };
  if (KIDS.test(`${title} ${path.replace(/[-_/]/g, ' ')}`)) return { ok: false, reason: 'child_product' };
  const photos = [...new Set([page.image, ...page.enrichedData.images].filter(url => typeof url === 'string' && url.startsWith('https://')))].slice(0, MAX_PHOTOS);
  if (photos.length < MIN_PHOTOS) return { ok: false, reason: 'too_few_photos' };
  const description = (page.description || '').trim();
  return {
    ok: true,
    item: {
      id: webCatalogId(key),
      title,
      brand,
      price: page.priceNumeric.toFixed(2),
      priceNumeric: page.priceNumeric,
      currency: 'USD',
      image: photos[0],
      url: page.url,
      source: 'web_catalog',
      enriched: true,
      ...(description ? { description: description.slice(0, 3000) } : {}),
      enrichedData: { images: photos },
      catalog: {
        adult: true,
        department: tags.department,
        country: 'US',
        currency: 'USD',
        retailer: page.finder.retailer,
        kind: tags.kind,
        category: tags.category,
        ...(tags.footwearType ? { footwearType: tags.footwearType } : {}),
        ...(tags.color ? { currentColor: tags.color } : {}),
        collectedAt,
        descriptionSource: description ? 'retailer' : 'not_provided',
        sourceCollection: 'web',
        trendSignals: [],
        styleTags: [],
      },
    },
  };
}

/** Prompt for the tagging step; the reply must be one JSON object. */
export function webCatalogTagPrompt(page: Pick<StorePage, 'title' | 'brand' | 'description'>): string {
  return [
    'Classify this fashion product for a shopping catalog. Reply with one JSON object only:',
    '{"department":"men"|"women","kind":"clothing"|"footwear"|"accessories",',
    `"category": one of ${CLOTHING_CATEGORIES.join(', ')} (clothing only),`,
    `"footwearType": one of ${FOOTWEAR_TYPES.join(', ')} (footwear only),`,
    '"color": the main colour in one or two words}',
    'Unisex items: pick the department the title or description names; if neither, use "women" for dresses and skirts, otherwise "men".',
    `Title: ${page.title}`,
    `Brand: ${page.brand}`,
    `Description: ${(page.description || '').slice(0, 600)}`,
  ].join('\n');
}
