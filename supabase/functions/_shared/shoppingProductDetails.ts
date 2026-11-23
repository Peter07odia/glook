// Pure model for the "immersive product" lookup behind a Google Shopping card:
// the stores selling it (with their real product links), photos and details.
// Shared by the shopping-product-details Edge Function and the app, so it
// must not touch Deno or React Native APIs.

export interface ProductOffer {
  store: string;
  title: string;
  link: string;
  price: string;
  priceNumeric: number | null;
  /** What the shopper pays with shipping and checkout deals, when Google knows it. */
  total: string;
  totalNumeric: number | null;
  shipping: string;
  tag?: string;
  rating: number | null;
  reviews: number | null;
  details: string[];
}

export interface ShoppingProductDetails {
  productId: string;
  title: string;
  brand: string;
  photos: string[];
  description: string;
  rating: number | null;
  reviews: number | null;
  priceRange: string;
  offers: ProductOffer[];
}

const MAX_PHOTOS = 12;
const MAX_OFFERS = 12;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Only real retailer pages: https, no credentials, not a search engine's own page. */
export function isRetailerLink(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return !/^google\.[a-z.]+$/.test(host) && !['shopping.google.com', 'api.hasdata.com', 'serpapi.com'].includes(host);
  } catch {
    return false;
  }
}

function moneyNumber(value: unknown): number | null {
  const direct = num(value);
  if (direct !== null) return direct;
  const match = str(value).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function readOffer(raw: unknown): ProductOffer | null {
  if (!isRecord(raw)) return null;
  const link = str(raw.link);
  const store = str(raw.name);
  if (!store || !isRetailerLink(link)) return null;
  const priceNumeric = moneyNumber(raw.extractedPrice ?? raw.price);
  const totalNumeric = moneyNumber(raw.extractedTotal ?? raw.total) ?? priceNumeric;
  return {
    store,
    title: str(raw.title),
    link,
    price: str(raw.price),
    priceNumeric,
    total: str(raw.total) || str(raw.price),
    totalNumeric,
    shipping: str(raw.shipping),
    ...(str(raw.tag) ? { tag: str(raw.tag) } : {}),
    rating: num(raw.rating),
    reviews: num(raw.reviews),
    details: Array.isArray(raw.detailsAndOffers) ? raw.detailsAndOffers.map(str).filter(Boolean).slice(0, 4) : [],
  };
}

/** Normalize HasData's immersive-product response. Null when it holds nothing usable. */
export function normalizeImmersiveProduct(data: unknown, productId: string): ShoppingProductDetails | null {
  const product = isRecord(data) && isRecord(data.productResults) ? data.productResults : null;
  if (!product) return null;
  const photos = [...new Set((Array.isArray(product.thumbnails) ? product.thumbnails : [])
    .map(str).filter(url => url.startsWith('https://')))].slice(0, MAX_PHOTOS);
  const seen = new Set<string>();
  const offers = (Array.isArray(product.stores) ? product.stores : [])
    .map(readOffer)
    .filter((offer): offer is ProductOffer => {
      if (!offer || seen.has(offer.store.toLowerCase())) return false;
      seen.add(offer.store.toLowerCase());
      return true;
    })
    .slice(0, MAX_OFFERS);
  const about = product.aboutTheProduct;
  const description = isRecord(about) ? str(about.description) : str(about);
  if (!offers.length && !photos.length) return null;
  return {
    productId,
    title: str(product.title),
    brand: str(product.brand),
    photos,
    description,
    rating: num(product.rating),
    reviews: num(product.reviews),
    priceRange: str(product.priceRange),
    offers,
  };
}

/** The offer the Shop button should open: lowest total, ties keep Google's order. */
export function bestOffer(offers: ProductOffer[]): ProductOffer | null {
  let best: ProductOffer | null = null;
  for (const offer of offers) {
    if (offer.totalNumeric === null) continue;
    if (!best || offer.totalNumeric < (best.totalNumeric as number)) best = offer;
  }
  return best ?? offers[0] ?? null;
}

/**
 * The product id the lookup token itself points at. HasData tokens are
 * base64url JSON (sometimes wrapped as a JWT) carrying Google's `productid`.
 * The shared cache is keyed by this, never by an id the client sends, so a
 * tampered request cannot file one product's details under another's id.
 */
export function tokenProductId(token: string, decode: (base64: string) => string): string | null {
  if (typeof token !== 'string' || token.length < 20 || token.length > 8000) return null;
  const parts = token.split('.');
  const payload = parts.length === 3 ? parts[1] : parts.length === 1 ? parts[0] : '';
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(payload)) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const json = JSON.parse(decode(base64));
    const id = isRecord(json) ? String(json.productid ?? '') : '';
    return isValidProductId(id) ? id : null;
  } catch {
    return null;
  }
}

/** Google Shopping product ids are long digit strings; reject anything else before spending a lookup. */
export function isValidProductId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{6,30}$/.test(value);
}
