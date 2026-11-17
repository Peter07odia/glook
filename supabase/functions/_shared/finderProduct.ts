import { finderMoney } from './finderMoney.ts';

import { FINDER_STORES as STORES, finderRetailerHost as host, finderRetailerUrl } from './finderRetailerPolicy.ts';
export { finderRetailerUrl } from './finderRetailerPolicy.ts';

type Node = Record<string, any>;
export interface FinderProduct {
  title: string; brand: string; url: string; image: string; description: string;
  price: string; priceNumeric: number; currency: string;
  enriched: true; enrichedData: { images: string[]; colors?: string[] };
  finder: { status: 'verified'; retailer: string; verifiedAt: string; shippingToUser: 'unknown' };
}
export type FinderDetail = { url: string; status: 'verified'; product: FinderProduct }
  | { url: string; status: 'unsupported' | 'unavailable' | 'not_product' };
const list = (value: any): any[] => Array.isArray(value) ? value : value == null ? [] : [value];
const typed = (node: Node, type: string) => list(node['@type']).includes(type);
const clean = (value: unknown, max = 6000) => typeof value === 'string'
  ? entities(value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).trim().slice(0, max) : '';
function entities(value: string): string {
  return value.replace(/&(?:amp|quot|apos|lt|gt|nbsp);|&#(?:x[\da-f]+|\d+);/gi, token => {
    const named: Record<string,string> = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };
    if (named[token.toLowerCase()]) return named[token.toLowerCase()];
    const code = token.toLowerCase().startsWith('&#x') ? parseInt(token.slice(3), 16) : parseInt(token.slice(2), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}
function roots(value: any): Node[] {
  if (Array.isArray(value)) return value.flatMap(roots);
  if (!value || typeof value !== 'object') return [];
  if (typed(value, 'ItemList') || typed(value, 'CollectionPage')) return [];
  if (typed(value, 'Product') || typed(value, 'ProductGroup')) return [value];
  return [...roots(value['@graph']), ...roots(value.mainEntity)];
}
function pathIdentity(value: string, base: string): string {
  try {
    const url = new URL(value, base);
    const retailer = STORES[host(url)];
    // Locale prefixes can differ from the canonical PDP, but the product slug cannot.
    return `${retailer}:${decodeURIComponent(url.pathname).replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/products\/)/i, '').replace(/\/$/, '')}`;
  } catch { return ''; }
}
function imageUrls(value: any, base: string): string[] {
  return list(value).flatMap(entry => {
    const raw = typeof entry === 'string' ? entry : entry?.url || entry?.contentUrl || entry?.src;
    try {
      if (typeof raw !== 'string' || !/^(?:https:\/\/|\/\/|\/)/i.test(raw)) return [];
      const url = new URL(entities(raw), base);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return [];
      // Only published assets are used. Request a larger rendition of that same Shopify asset.
      if ((url.hostname === 'cdn.shopify.com' || url.pathname.startsWith('/cdn/shop/')) && !/signature|token/i.test(url.search)) {
        for (const name of ['width','height','crop','crop_left','crop_top','crop_width','crop_height']) url.searchParams.delete(name);
        url.searchParams.set('width', '1600');
      }
      return [url.toString()];
    } catch { return []; }
  });
}
function gallery(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter(value => {
    const url = new URL(value);
    const sameShopifyAsset = /(?:\/cdn\/shop\/|\/s\/files\/[^/]+\/[^/]+\/[^/]+\/)(.+)$/.exec(url.pathname)?.[1];
    const identity = sameShopifyAsset ? `${sameShopifyAsset}?v=${url.searchParams.get('v') || ''}` : value;
    if (seen.has(identity)) return false;
    seen.add(identity); return true;
  }).slice(0, 12);
}
const slug = (value: unknown) => clean(value).toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The requested PDP's own Product, not recommendation or collection schema. */
export function parseFinderProduct(html: string, rawUrl: string): FinderProduct | null {
  const requested = finderRetailerUrl(rawUrl);
  if (!requested) return null;
  const candidates: Node[] = [];
  for (const script of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { candidates.push(...roots(JSON.parse(script[1]))); } catch { /* unusable schema */ }
  }
  const identity = pathIdentity(rawUrl, rawUrl);
  const matches = candidates.filter(node => {
    const urls = [node.url, node['@id'], typeof node.mainEntityOfPage === 'string' ? node.mainEntityOfPage : node.mainEntityOfPage?.['@id']].filter(v => typeof v === 'string');
    return urls.some(value => pathIdentity(value, rawUrl) === identity);
  });
  // An unambiguous single Product with no explicit mismatching URL is also common.
  const root = matches.find(node => typed(node, 'ProductGroup')) || matches[0]
    || (candidates.length === 1 && !candidates[0].url && !candidates[0]['@id'] ? candidates[0] : null);
  if (!root) return null;
  const variants = list(root.hasVariant).filter(v => v && typeof v === 'object');
  const color = slug(requested.searchParams.get('color') || requested.searchParams.get('colour'));
  const variantId = requested.searchParams.get('variant');
  let selected = root;
  if (variants.length) {
    const sameColor = color ? variants.filter(v => slug(v.color) === color) : variants;
    const exact = variantId ? variants.find(v => list(v.offers).some(o => {
      try { return new URL(o.url, rawUrl).searchParams.get('variant') === variantId; } catch { return false; }
    })) : undefined;
    if ((color && !sameColor.length) || (variantId && !exact)) return null;
    selected = exact || sameColor[0];
    if (color && slug(selected.color) !== color) return null;
  } else if (color && root.color && slug(root.color) !== color) return null;
  const offers = list(selected.offers).filter(offer => offer && typeof offer === 'object');
  const exactOffer = variantId ? offers.find(o => {
    try { return new URL(o.url, rawUrl).searchParams.get('variant') === variantId; } catch { return false; }
  }) : undefined;
  if (variantId && !variants.length && !exactOffer) return null;
  const offer = exactOffer || offers[0];
  const amount = offer?.price ?? offer?.priceSpecification?.price;
  const code = offer?.priceCurrency ?? offer?.priceSpecification?.priceCurrency;
  const numeric = typeof amount === 'number' ? amount : typeof amount === 'string' && /^\d+(?:\.\d+)?$/.test(amount.trim()) ? Number(amount) : NaN;
  const money = finderMoney({ extracted_value: numeric, currency: code });
  if (!money.currency || money.priceNumeric === null || !money.price) return null;
  const title = clean(root.name || selected.name, 300);
  const selectedColor = clean(selected.color || root.color, 80);
  let images = imageUrls(selected.image, rawUrl);
  const colors = [...new Set(variants.map(v => slug(v.color)).filter(Boolean))];
  // A group gallery is safe only for one colour, or when tied to the selected colour below.
  if (colors.length <= 1) images.push(...imageUrls(root.image, rawUrl));
  if (host(requested) === 'fashionnova.com' && title && selectedColor) {
    const bound: string[] = [];
    for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
      const attr: Record<string,string> = {};
      for (const item of match[0].matchAll(/([\w-]+)\s*=\s*["']([^"']*)["']/g)) attr[item[1].toLowerCase()] = entities(item[2]);
      const alt = slug(attr.alt);
      if (alt === slug(`${title} - ${selectedColor}`)) bound.push(...imageUrls(attr.src || attr['data-src'], rawUrl));
    }
    if (bound.length) images = bound;
  }
  images = gallery(images);
  if (!title || !images.length) return null;
  const brand = clean(typeof root.brand === 'string' ? root.brand : root.brand?.name, 100) || STORES[host(requested)];
  return { title, brand, url: rawUrl, image: images[0], description: clean(root.description || selected.description),
    price: money.price, priceNumeric: money.priceNumeric, currency: money.currency, enriched: true,
    enrichedData: { images, ...(selectedColor ? { colors: [selectedColor] } : {}) },
    finder: { status: 'verified', retailer: STORES[host(requested)], verifiedAt: new Date().toISOString(), shippingToUser: 'unknown' } };
}

/** Shopify's published JSON supplies extra photos only; the HTML offer owns money. */
export function addFinderShopifyGallery(product: FinderProduct, json: any): FinderProduct {
  const source = json?.product;
  if (!source || slug(source.title) !== slug(product.title)) return product;
  const variants = list(source.variants), params = new URL(product.url).searchParams;
  const id = params.get('variant'), color = params.get('color') || params.get('colour');
  // Multi-colour feeds need an exact variant/image binding, not all product images.
  const colorOption = list(source.options).findIndex(o => /colou?r/i.test(o.name || o));
  const distinctColors = new Set(variants.map(v => colorOption >= 0 ? v[`option${colorOption + 1}`] : null).filter(Boolean));
  let photos = list(source.images);
  if (id || color || distinctColors.size > 1) {
    const chosen = variants.filter(v => id ? String(v.id) === id : slug(v[`option${colorOption + 1}`]) === slug(color || product.enrichedData.colors?.[0]));
    const ids = new Set(chosen.map(v => String(v.image_id)).filter(v => v !== 'undefined' && v !== 'null'));
    photos = photos.filter(photo => ids.has(String(photo.id)) || list(photo.variant_ids).some(v => chosen.some(c => String(c.id) === String(v))));
  }
  const images = gallery([...imageUrls(photos, product.url), ...product.enrichedData.images]);
  return { ...product, image: images[0], description: clean(source.body_html) || product.description, enrichedData: { ...product.enrichedData, images } };
}

// Bound each download, validate every redirect, and never follow a retailer link to an arbitrary host.
async function publicPage(url: URL, fetcher: typeof fetch, signal: AbortSignal): Promise<{ text: string; url: URL } | null> {
  for (let redirect = 0; redirect <= 3; redirect++) {
    if (!STORES[host(url)] || url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    const response = await fetcher(url, { redirect: 'manual', signal, headers: { Accept: 'text/html,application/json', 'User-Agent': 'Glook/1.0 (product information)' } });
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) return null;
      const next = new URL(location, url);
      if (STORES[host(next)] !== STORES[host(url)] || !finderRetailerUrl(next.toString().replace(/\.json$/, ''))) return null;
      url = next; continue;
    }
    if (!response.ok || Number(response.headers.get('content-length') || 0) > 3_000_000) { await response.body?.cancel(); return null; }
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        size += value.length; if (size > 3_000_000) { await reader.cancel(); return null; } chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return { text: new TextDecoder().decode(bytes), url };
  }
  return null;
}

export async function readFinderProduct(rawUrl: string, fetcher: typeof fetch = fetch): Promise<FinderDetail> {
  const url = finderRetailerUrl(rawUrl);
  if (!url) return { url: rawUrl, status: 'unsupported' };
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const page = await publicPage(url, fetcher, controller.signal);
    if (!page) return { url: rawUrl, status: 'unavailable' };
    let product = parseFinderProduct(page.text, page.url.toString());
    if (!product) return { url: rawUrl, status: 'not_product' };
    // The exact same PDP's public feed; no storefront crawling or inventory import.
    if (product.enrichedData.images.length < 4 && /\/products\/[^/]+\/?$/.test(page.url.pathname) && host(page.url) !== 'fashionnova.com') {
      const feedUrl = new URL(page.url); feedUrl.pathname = feedUrl.pathname.replace(/\/$/, '') + '.json';
      try {
        const feed = await publicPage(feedUrl, fetcher, controller.signal);
        if (feed) product = addFinderShopifyGallery(product, JSON.parse(feed.text));
      } catch { /* Keep the verified HTML product if the optional gallery is unavailable. */ }
    }
    return { url: rawUrl, status: 'verified', product };
  } catch { return { url: rawUrl, status: 'unavailable' }; }
  finally { clearTimeout(timer); }
}
