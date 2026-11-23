export type FashionSearchProvider = 'hasdata' | 'serpapi';
export type FashionSearchSurface = 'search' | 'trending' | 'discover' | 'similar' | 'planner-match' | 'guided-shopping';
export type FashionSearchEndpoint = 'images' | 'shopping';

export interface UnifiedSearchItem {
  title: string;
  price: string;
  priceNumeric: number | null;
  brand: string;
  merchant: string;
  image: string;
  hotspotImage?: string;
  originalImageUrl?: string;
  url: string;
  rating: number | null;
  reviewCount: number | null;
  source: 'google_images' | 'google_shopping' | 'amazon' | string;
  delivery: string;
  productId?: string;
  immersiveProductPageToken?: string;
  detailLookupUrl?: string;
  /** Which provider issued this result; lookup tokens only work with their own provider. */
  provider?: FashionSearchProvider;
}

interface NormalizeOptions {
  query: string;
  limit: number;
}

interface CacheKeyInput {
  provider: FashionSearchProvider;
  surface: FashionSearchSurface;
  market: string;
  query: string;
  limit: number;
}

interface DiscoverPoolKeyInput {
  category: string;
  market: string;
  segmentKey: string;
  item: UnifiedSearchItem;
}

export function parseSerpApiKeys(...values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];

  values
    .flatMap((value) => String(value || '').split(','))
    .map((value) => value.trim())
    .filter(Boolean)
    .forEach((key) => {
      if (seen.has(key)) return;
      seen.add(key);
      keys.push(key);
    });

  return keys;
}

export function parsePrice(raw: string | number | undefined | null): { display: string; numeric: number | null } {
  if (raw == null) return { display: '', numeric: null };
  if (typeof raw === 'number') return { display: `$${raw.toFixed(2)}`, numeric: raw };

  const str = String(raw);
  const match = str.match(/[\d,]+\.?\d*/);
  if (!match) return { display: str, numeric: null };

  const numeric = parseFloat(match[0].replace(/,/g, ''));
  return { display: str.startsWith('$') ? str : `$${numeric.toFixed(2)}`, numeric };
}

export function normalizeHasDataImages(data: Record<string, unknown>, options: NormalizeOptions): UnifiedSearchItem[] {
  const items = readArray(data, 'imagesResults', 'imageResults', 'images_results', 'items');
  return items
    .map((item): UnifiedSearchItem => {
      const title = readString(item, 'title') || options.query;
      const source = readString(item, 'source', 'domain');
      const original = readString(item, 'original', 'image', 'imageUrl', 'urlImage');
      const thumbnail = readString(item, 'thumbnail', 'thumbnailUrl');
      const image = original || thumbnail;
      const url = readString(item, 'link', 'sourceUrl', 'url');

      return {
        title,
        price: '',
        priceNumeric: null,
        brand: '',
        merchant: source,
        image,
        hotspotImage: image || undefined,
        originalImageUrl: original || image || undefined,
        url,
        rating: null,
        reviewCount: null,
        source: 'google_images',
        delivery: '',
      };
    })
    .filter((item) => Boolean(item.image && item.url))
    .slice(0, options.limit);
}

export function normalizeHasDataShopping(data: Record<string, unknown>, options: NormalizeOptions): UnifiedSearchItem[] {
  const items = readArray(data, 'shoppingResults', 'shopping_results', 'items', 'results');
  return items
    .map((item): UnifiedSearchItem => {
      const title = readString(item, 'title', 'name');
      const merchant = readString(item, 'source', 'merchant', 'seller', 'shop');
      const price = parsePrice(readValue(item, 'extractedPrice', 'extracted_price', 'price') as string | number | null | undefined);
      const detailLookupUrl = readString(item, 'hasdataLink', 'detailLookupUrl');
      const url = readString(item, 'link', 'productLink', 'product_link', 'url') || detailLookupUrl;

      return {
        title,
        price: readString(item, 'price') || price.display,
        priceNumeric: price.numeric,
        brand: readString(item, 'brand') || merchant || extractBrand(title),
        merchant,
        image: readString(item, 'thumbnail', 'image', 'imageUrl'),
        url,
        rating: readNumber(item, 'rating'),
        reviewCount: readNumber(item, 'reviews', 'reviewCount'),
        source: 'google_shopping',
        delivery: readString(item, 'delivery', 'shipping'),
        productId: readString(item, 'productId', 'product_id'),
        immersiveProductPageToken: readString(item, 'immersiveProductPageToken'),
        detailLookupUrl: detailLookupUrl || undefined,
      };
    })
    .filter((item) => Boolean(item.title && item.image && item.url))
    .slice(0, options.limit);
}

export function normalizeHasDataImmersiveProduct(data: Record<string, unknown>, options: NormalizeOptions): UnifiedSearchItem[] {
  const product = readRecord(data, 'productResults', 'product_results') ?? data;
  const stores = readArray(product, 'stores');
  const thumbnails = readStringArray(product, 'thumbnails');
  const productTitle = readString(product, 'title', 'name') || options.query;
  const image = thumbnails[0] || readString(product, 'thumbnail', 'image');

  return stores
    .map((store): UnifiedSearchItem => {
      const merchant = readString(store, 'name', 'merchant', 'source');
      const price = parsePrice(readValue(store, 'extractedPrice', 'extracted_price', 'price') as string | number | null | undefined);
      return {
        title: readString(store, 'title') || productTitle,
        price: readString(store, 'price') || price.display,
        priceNumeric: price.numeric,
        brand: merchant || extractBrand(productTitle),
        merchant,
        image,
        url: readString(store, 'link', 'url'),
        rating: readNumber(store, 'rating'),
        reviewCount: readNumber(store, 'reviews', 'reviewCount'),
        source: 'google_shopping',
        delivery: readString(store, 'shipping', 'delivery'),
      };
    })
    .filter((item) => Boolean(item.title && item.image && item.url))
    .slice(0, options.limit);
}

export function resolveSearchEndpoint(_surface: FashionSearchSurface): 'shopping' {
  return 'shopping';
}

/**
 * Broad cache fallback is safe only for browse feeds. An intent-driven search
 * must never borrow the latest unrelated query merely to avoid an empty state.
 */
export function allowsBroadCacheFallback(surface: FashionSearchSurface): boolean {
  return surface === 'discover' || surface === 'trending';
}

export function normalizeSerpGoogleImages(data: Record<string, unknown>, options: NormalizeOptions): UnifiedSearchItem[] {
  const items = readArray(data, 'images_results', 'image_results');
  return items
    .map((item): UnifiedSearchItem => {
      const original = readString(item, 'original', 'image', 'thumbnail');
      const thumbnail = readString(item, 'thumbnail');
      const image = original || thumbnail;
      return {
        title: readString(item, 'title') || options.query,
        price: '',
        priceNumeric: null,
        brand: '',
        merchant: readString(item, 'source', 'domain'),
        image,
        hotspotImage: image || undefined,
        originalImageUrl: original || image || undefined,
        url: readString(item, 'link', 'source', 'original'),
        rating: null,
        reviewCount: null,
        source: 'google_images',
        delivery: '',
      };
    })
    .filter((item) => Boolean(item.image && item.url))
    .slice(0, options.limit);
}

export function normalizeSerpGoogleShopping(data: Record<string, unknown>, options: NormalizeOptions): UnifiedSearchItem[] {
  const items = readArray(data, 'shopping_results');
  return items
    .map((item): UnifiedSearchItem => {
      const title = readString(item, 'title');
      const price = parsePrice(readValue(item, 'extracted_price', 'price') as string | number | null | undefined);
      const merchant = readString(item, 'source', 'merchant');
      return {
        title,
        price: readString(item, 'price') || price.display,
        priceNumeric: price.numeric,
        brand: readString(item, 'brand') || merchant || extractBrand(title),
        merchant,
        image: readString(item, 'thumbnail'),
        // SerpAPI sometimes puts the same generic Google Shopping link on
        // every card. Prefer the product-specific link and preserve the id so
        // the deduper does not collapse a full shopping shelf into one item.
        url: readString(item, 'product_link', 'link'),
        rating: readNumber(item, 'rating'),
        reviewCount: readNumber(item, 'reviews'),
        source: 'google_shopping',
        delivery: readString(item, 'delivery'),
        productId: readString(item, 'product_id', 'productId'),
        immersiveProductPageToken: readString(item, 'immersive_product_page_token', 'immersiveProductPageToken'),
      };
    })
    .filter((item) => Boolean(item.title && item.image && item.url))
    .slice(0, options.limit);
}

export function normalizeSerpAmazon(data: Record<string, unknown>, options: NormalizeOptions): UnifiedSearchItem[] {
  const items = readArray(data, 'organic_results');
  return items
    .map((item): UnifiedSearchItem => {
      const title = readString(item, 'title');
      const price = parsePrice(readValue(item, 'extracted_price', 'price') as string | number | null | undefined);
      const rawDelivery = item.delivery;
      const delivery = Array.isArray(rawDelivery)
        ? String(rawDelivery[0] || '')
        : readString(item, 'delivery') || (item.prime === true ? 'Prime delivery' : '');
      return {
        title,
        price: readString(item, 'price') || price.display,
        priceNumeric: price.numeric,
        brand: readString(item, 'brand') || extractBrand(title),
        merchant: 'Amazon',
        image: readString(item, 'thumbnail'),
        url: readString(item, 'link'),
        rating: readNumber(item, 'rating'),
        reviewCount: readNumber(item, 'reviews'),
        source: 'amazon',
        delivery,
      };
    })
    .filter((item) => Boolean(item.title && item.image && item.url))
    .slice(0, options.limit);
}

export function deduplicateResults(results: UnifiedSearchItem[]): UnifiedSearchItem[] {
  const seen = new Set<string>();
  return results.filter((item) => {
    const seed = item.productId || item.detailLookupUrl || item.url || `${item.title}|${item.image}`;
    const key = seed.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function buildFashionSearchCacheKey(input: CacheKeyInput): string {
  const normalizedQuery = normalizeQuery(input.query);
  const seed = [
    input.provider,
    input.surface,
    input.market.toLowerCase(),
    input.limit,
    normalizedQuery,
  ].join('|');
  return `fashion:${input.provider}:${input.surface}:${input.market.toLowerCase()}:${hashString(seed)}`;
}

export function buildDiscoverPoolKey(input: DiscoverPoolKeyInput): string {
  const seed = [
    input.category.trim().toLowerCase(),
    input.market.trim().toLowerCase(),
    input.segmentKey.trim().toLowerCase(),
    input.item.url || input.item.image || input.item.title,
  ].join('|');
  return `discover:${hashString(seed)}`;
}

export function scoreSearchResults(results: UnifiedSearchItem[], expectedCount = results.length): number {
  if (!results.length) return 0;
  const fieldTotal = results.reduce((sum, item) => {
    const hasCore = Number(Boolean(item.title)) + Number(Boolean(item.image)) + Number(Boolean(item.url));
    const hasProductFacts = item.source === 'google_images'
      ? Number(Boolean(item.merchant))
      : Number(Boolean(item.priceNumeric != null)) + Number(Boolean(item.merchant));
    return sum + hasCore + hasProductFacts;
  }, 0);
  const maxPerItem = results[0]?.source === 'google_images' ? 4 : 5;
  const fieldScore = fieldTotal / (results.length * maxPerItem);
  const countScore = expectedCount > 0 ? Math.min(results.length / expectedCount, 1) : 1;
  return Math.round((fieldScore * countScore) * 100) / 100;
}

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

function hashString(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function extractBrand(title: string): string {
  if (!title) return '';
  const knownBrands = ['Nike', 'Adidas', 'Zara', 'H&M', 'Gucci', 'Prada', 'Levi\'s', 'Gap', 'Uniqlo', 'Puma', 'Reebok', 'New Balance', 'Under Armour', 'Calvin Klein', 'Ralph Lauren', 'Tommy Hilfiger', 'Versace', 'Balenciaga', 'Chanel', 'Dior', 'Louis Vuitton', 'Burberry', 'Fendi', 'Coach', 'Michael Kors'];
  for (const brand of knownBrands) {
    if (title.toLowerCase().includes(brand.toLowerCase())) return brand;
  }
  return title.split(' ')[0] || '';
}

function readValue(record: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function readString(record: Record<string, unknown>, ...keys: string[]): string {
  const value = readValue(record, ...keys);
  return typeof value === 'string' ? value.trim() : '';
}

function readNumber(record: Record<string, unknown>, ...keys: string[]): number | null {
  const value = readValue(record, ...keys);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value.replace(/,/g, ''));
    if (Number.isFinite(numeric)) return numeric;
  }
  return null;
}

function readRecord(record: Record<string, unknown>, ...keys: string[]): Record<string, unknown> | null {
  const value = readValue(record, ...keys);
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function readArray(record: Record<string, unknown>, ...keys: string[]): Record<string, unknown>[] {
  const value = readValue(record, ...keys);
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    : [];
}

function readStringArray(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : [];
}
