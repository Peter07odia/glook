import type { ProductEnrichment, SearchResult } from '../../services/search/GoogleSearchService';
import { productPhotoGallery } from '../../lib/productImages';
import { extractBrandFromText } from '../../services/brandExtraction';

export interface PresentedProduct {
  id: string;
  title: string;
  brand?: string;
  price?: string | number;
  currency?: string;
  image?: string;
  url?: string;
  description?: string;
  enriched?: boolean;
  enrichedData?: ProductEnrichment;
  finder?: SearchResult['finder'];
  catalog?: Partial<NonNullable<SearchResult['catalog']>>;
}

/** Keep the canonical product photo first; never manufacture gallery views. */
export function getProductImages(product: Pick<PresentedProduct, 'image' | 'enrichedData'>): string[] {
  const candidates: unknown[] = [product.image, ...(product.enrichedData?.images || [])];
  return productPhotoGallery(candidates);
}

export function getProductBrand(product: Pick<PresentedProduct, 'brand' | 'title'>): string {
  const brand = product.brand?.trim();
  if (brand && !/^(unknown( brand)?|fashion item|n\/a)$/i.test(brand)) return brand;
  return extractBrandFromText(product.title) || '';
}

export function formatProductPrice(price?: string | number, currency?: string): string | undefined {
  if (price === undefined || price === null || price === '') return undefined;
  if (typeof price === 'number' && !Number.isFinite(price)) return undefined;
  const text = typeof price === 'number' ? price.toFixed(2) : price.trim();
  if (!text) return undefined;
  // Qualify ambiguous dollar prices only when the source supplied the currency.
  const code = currency?.toUpperCase();
  const symbols: Record<string, string> = { USD: 'US$', CAD: 'CA$', AUD: 'A$', GBP: '£', EUR: '€' };
  if (code && symbols[code] && /^\$?\s*[\d,]+(?:\.\d+)?$/.test(text)) {
    return `${symbols[code]}${text.replace(/^\$?\s*/, '')}`;
  }
  return text;
}

export function getProductShopAction(url?: string): { url: string; label: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    // Search-provider lookup endpoints require server-side enrichment. They
    // are not public shopping pages and must never be opened as one.
    if (['api.hasdata.com', 'serpapi.com'].some(domain => host === domain || host.endsWith(`.${domain}`))) return null;
    // Inspiration pages are not retailer product links.
    if (['pinterest.com', 'pin.it', 'instagram.com', 'facebook.com', 'tiktok.com']
      .some(domain => host === domain || host.endsWith(`.${domain}`))) return null;
    if (/^(www\.)?google\.[a-z.]+$/.test(host) || host === 'shopping.google.com') {
      const immersiveListing = parsed.pathname === '/search'
        && parsed.searchParams.get('ibp') === 'oshop'
        && /(?:^|,)(?:catalogid|productid|gpcid):\d+(?:,|$)/i.test(parsed.searchParams.get('prds') ?? '');
      return parsed.pathname.startsWith('/shopping/product/') || immersiveListing
        ? { url: url.trim(), label: 'View listing' }
        : null;
    }
    return { url: url.trim(), label: 'Shop' };
  } catch { return null; }
}

export function hasProductDetails(product: PresentedProduct): boolean {
  return Boolean((product.description?.trim() && product.description.trim() !== product.title.trim())
    || product.enrichedData?.features?.some(feature => feature.trim()));
}

/** Hide a trailing color variant from the display title; retain source facts. */
export function getProductDisplayTitle(product: Pick<PresentedProduct, 'title' | 'enrichedData'>): string {
  const colors = product.enrichedData?.colors || [];
  const commonColor = /^(?:black|white|ivory|cream|beige|brown|tan|camel|navy|blue|green|red|pink|blush|gold|silver|grey|gray|yellow|orange|purple|burgundy|plum|taupe|khaki|olive|chocolate|charcoal|ecru|nude|multicolou?r|metallic)(?:\s+(?:gold|silver|blue|green|pink|red|brown|grey|gray|white|black))?$/i;
  const parts = product.title.split(/\s+[-–—|]\s+|[\r\n]+/);
  if (parts.length < 2) return product.title;
  const suffix = parts[parts.length - 1].trim();
  const known = colors.some(color => color.trim().toLowerCase() === suffix.toLowerCase());
  if (known || suffix.split(/\s*[/&,+]\s*/).every(color => commonColor.test(color))) return parts.slice(0,-1).join(' - ').trim();
  return product.title;
}
