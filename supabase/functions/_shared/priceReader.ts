/**
 * Reads a product's live price from a curated-catalog retailer page.
 *
 * Pure parsing + an injectable fetch so it runs in Deno (Edge Functions) and
 * Jest alike. Two sources, in order:
 *   1. JSON-LD Product offers embedded in the product page (41/43 catalog
 *      retailers, usually with an explicit currency).
 *   2. Shopify's public `<product>.js` endpoint, for Shopify stores whose HTML
 *      blocks server fetches (Meshki). It carries no currency.
 *
 * Several stores localise price and currency by visitor IP, so a reading is
 * only comparable with an earlier one taken by the same method in the same
 * currency (see `isComparableReading`).
 */

export type PriceReadMethod = 'jsonld' | 'shopify';

export interface PriceReading {
  price: number;
  currency: string | null;
  available: boolean | null;
  method: PriceReadMethod;
}

/** Hosts of the curated catalog. Only these are ever fetched (no open proxy). */
export const PRICE_WATCH_HOSTS: ReadonlySet<string> = new Set([
  'amiri.com', 'app.houseofcb.com', 'birdies.com', 'cultgaia.com', 'fearofgod.com',
  'illesteva.com', 'jadedldn.com', 'kith.com', 'lespecs.com', 'ninewest.com', 'nrml.ca',
  'representclo.com', 'size.ca', 'skims.com', 'us.balmain.com', 'us.boohoo.com',
  'us.ohpolly.com', 'us.princesspolly.com', 'us.puma.com', 'us.self-portrait.com',
  'whitefoxboutique.com', 'www.alexanderwang.com', 'www.balenciaga.com', 'www.deadstock.ca',
  'www.diffeyewear.com', 'www.dolcevita.com', 'www.dynamiteclothing.com', 'www.fashionnova.com',
  'www.gap.com', 'www.meshki.us', 'www.miumiu.com', 'www.nike.com', 'www.prada.com',
  'www.prettylittlething.us', 'www.quay.com', 'www.rickowens.eu', 'www.riverisland.com',
  'www.solestop.com', 'www.stevemadden.com', 'www.timberland.com',
]);

/** A price must fall at least this fraction below the reference to count as a drop. */
export const PRICE_DROP_MIN_FRACTION = 0.05;

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, '');
const BARE_WATCH_HOSTS = new Set([...PRICE_WATCH_HOSTS].map(bareHost));

export function isTrackableProductUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 2048) return false;
  try {
    const url = new URL(raw);
    // www./bare variants are the same store (deadstock.ca redirects off www).
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && BARE_WATCH_HOSTS.has(bareHost(url.hostname));
  } catch {
    return false;
  }
}

function toPrice(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(/,/g, '').trim()) : NaN;
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? Math.round(n * 100) / 100 : null;
}

function toCurrency(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value.trim().toUpperCase()) ? value.trim().toUpperCase() : null;
}

function toAvailability(value: unknown): boolean | null {
  if (typeof value !== 'string') return null;
  if (/InStock|LimitedAvailability|PreOrder|OnlineOnly/i.test(value)) return true;
  if (/OutOfStock|SoldOut|Discontinued/i.test(value)) return false;
  return null;
}

function hasType(node: Record<string, unknown>, type: string): boolean {
  const t = node['@type'];
  return t === type || (Array.isArray(t) && t.includes(type));
}

function* walk(value: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(value)) {
    for (const v of value) yield* walk(v);
  } else if (value && typeof value === 'object') {
    const node = value as Record<string, unknown>;
    yield node;
    for (const key of ['@graph', 'mainEntity', 'hasVariant']) if (key in node) yield* walk(node[key]);
  }
}

interface OfferCandidate { price: number; currency: string | null; available: boolean | null; url: string; sku: string; color: string }

/** Current price from a priceSpecification list, skipping strikethrough/list ("was") prices. */
function specificationPrice(spec: unknown): { price: number; currency: string | null } | null {
  const list = Array.isArray(spec) ? spec : spec ? [spec] : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const s = entry as Record<string, unknown>;
    if (typeof s.priceType === 'string' && /Strikethrough|ListPrice|MSRP/i.test(s.priceType)) continue;
    const price = toPrice(s.price);
    if (price !== null) return { price, currency: toCurrency(s.priceCurrency) };
  }
  return null;
}

const slug = (value: unknown) => (typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '');

function offersOf(product: Record<string, unknown>): OfferCandidate[] {
  const raw = product.offers;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: OfferCandidate[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const offer = entry as Record<string, unknown>;
    // AggregateOffer: the low price is the honest "from" price.
    const spec = specificationPrice(offer.priceSpecification);
    const price = toPrice(offer.price) ?? toPrice(offer.lowPrice) ?? spec?.price ?? null;
    if (price === null) continue;
    out.push({
      price,
      currency: toCurrency(offer.priceCurrency) ?? spec?.currency ?? null,
      color: slug(offer.color ?? product.color),
      available: toAvailability(offer.availability),
      url: typeof offer.url === 'string' ? offer.url : '',
      sku: offer.sku == null ? '' : String(offer.sku),
    });
  }
  return out;
}

function variantId(productUrl: string): string | null {
  try {
    return new URL(productUrl).searchParams.get('variant');
  } catch {
    return null;
  }
}

/** Colour-split listings (Fashion Nova `?color=`, boohoo/PLT `?colour=`). */
function colorParam(productUrl: string): string {
  try {
    const params = new URL(productUrl).searchParams;
    return slug(params.get('color') ?? params.get('colour'));
  } catch {
    return '';
  }
}

function offerColor(offer: OfferCandidate): string {
  if (offer.color) return offer.color;
  try {
    const params = new URL(offer.url, 'https://x.invalid').searchParams;
    return slug(params.get('color') ?? params.get('colour'));
  } catch {
    return '';
  }
}

/**
 * The page's own Product (first one with offers). Recommendation carousels
 * can embed further Products later in the page; they are ignored.
 */
export function readJsonLdPrice(html: string, productUrl: string): PriceReading | null {
  const scripts = html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of scripts) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(match[1].trim());
    } catch {
      continue;
    }
    for (const node of walk(parsed)) {
      if (!hasType(node, 'Product') && !hasType(node, 'ProductGroup')) continue;
      let offers = offersOf(node);
      if (!offers.length && Array.isArray(node.hasVariant)) {
        offers = (node.hasVariant as unknown[]).flatMap(v => (v && typeof v === 'object' ? offersOf(v as Record<string, unknown>) : []));
      }
      if (!offers.length) continue;

      const variant = variantId(productUrl);
      const exact = variant ? offers.find(o => o.url.includes(`variant=${variant}`) || o.sku === variant) : undefined;
      const color = colorParam(productUrl);
      const sameColor = color ? offers.filter(o => offerColor(o) === color) : [];
      const pool = exact ? [exact] : sameColor.length ? sameColor : offers;
      const inStock = pool.filter(o => o.available !== false);
      const pick = (inStock.length ? inStock : pool).reduce((low, o) => (o.price < low.price ? o : low));
      return {
        price: pick.price,
        currency: pick.currency ?? toCurrency((node.offers as Record<string, unknown> | undefined)?.priceCurrency),
        available: pool.some(o => o.available === true) ? true : pool.every(o => o.available === false) ? false : null,
        method: 'jsonld',
      };
    }
  }
  return null;
}

/** Shopify `/products/<handle>.js`: prices are integer minor units, no currency. */
export function readShopifyProductJs(json: unknown, productUrl: string): PriceReading | null {
  if (!json || typeof json !== 'object') return null;
  const product = json as { variants?: Array<Record<string, unknown>>; price?: unknown; available?: unknown };
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const wanted = variantId(productUrl);
  const exact = wanted ? variants.find(v => String(v.id) === wanted) : undefined;
  const inStock = variants.filter(v => v.available === true);
  const pool = exact ? [exact] : inStock.length ? inStock : variants;
  const cents = pool.length
    ? Math.min(...pool.map(v => Number(v.price)).filter(Number.isFinite))
    : Number(product.price);
  const price = Number.isFinite(cents) ? toPrice(cents / 100) : null;
  if (price === null) return null;
  return {
    price,
    currency: null,
    available: exact ? exact.available === true : typeof product.available === 'boolean' ? product.available : null,
    method: 'shopify',
  };
}

export function shopifyJsUrl(productUrl: string): string | null {
  try {
    const url = new URL(productUrl);
    if (!/\/products\/[^/]+\/?$/.test(url.pathname)) return null;
    return `${url.origin}${url.pathname.replace(/\/$/, '')}.js`;
  } catch {
    return null;
  }
}

const USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAX_BODY_CHARS = 4_000_000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

async function fetchText(fetchImpl: FetchLike, url: string, accept: string): Promise<string | null> {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: accept },
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
  });
  // A redirect off the catalog hosts is never followed into parsing.
  if (!response.ok || (response.url && !isTrackableProductUrl(response.url))) return null;
  const text = await response.text();
  return text.length > MAX_BODY_CHARS ? text.slice(0, MAX_BODY_CHARS) : text;
}

/** Live price for an allow-listed product URL, or null when the page has none we can read. */
export async function readProductPrice(productUrl: string, fetchImpl: FetchLike = fetch): Promise<PriceReading | null> {
  if (!isTrackableProductUrl(productUrl)) return null;
  try {
    const html = await fetchText(fetchImpl, productUrl, 'text/html,application/xhtml+xml');
    const fromPage = html ? readJsonLdPrice(html, productUrl) : null;
    if (fromPage) return fromPage;
  } catch {
    // Fall through to the Shopify endpoint.
  }
  const jsUrl = shopifyJsUrl(productUrl);
  if (!jsUrl) return null;
  try {
    const body = await fetchText(fetchImpl, jsUrl, 'application/json');
    return body ? readShopifyProductJs(JSON.parse(body), productUrl) : null;
  } catch {
    return null;
  }
}

/** Readings are only comparable when taken the same way in the same currency. */
export function isComparableReading(
  baseline: { method: string | null; currency: string | null },
  current: Pick<PriceReading, 'method' | 'currency'>,
): boolean {
  return baseline.method === current.method && (baseline.currency ?? null) === (current.currency ?? null);
}

/**
 * A drop worth a notification: at least 5% below the starting price AND below
 * any price we already notified about, so a user hears about each new low once.
 */
export function isNotifiablePriceDrop(input: {
  baselinePrice: number;
  lastNotifiedPrice: number | null;
  currentPrice: number;
  available: boolean | null;
}): boolean {
  if (input.available === false) return false;
  const reference = input.lastNotifiedPrice == null
    ? input.baselinePrice
    : Math.min(input.baselinePrice, input.lastNotifiedPrice);
  return input.currentPrice <= reference * (1 - PRICE_DROP_MIN_FRACTION);
}

export function formatPrice(price: number, currency: string | null): string {
  const amount = price % 1 === 0 ? price.toFixed(0) : price.toFixed(2);
  if (currency === 'USD') return `$${amount}`;
  if (currency === 'CAD') return `CA$${amount}`;
  return currency ? `${currency} ${amount}` : `$${amount}`;
}
