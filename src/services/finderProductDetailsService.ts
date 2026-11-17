import { supabase } from '../lib/supabase';
import type { SearchResult } from './search/GoogleSearchService';
import { withProductPhotos } from '../lib/productImages';
import { catalogBrowseService } from './catalogBrowseService';
// Pure shared URL policy; no Deno APIs or server secrets enter the mobile bundle.
import { finderDiscoveryUrl, finderRetailerHost, FINDER_STORES } from '../../supabase/functions/_shared/finderRetailerPolicy';

type ProductDetails = Pick<SearchResult, 'title' | 'brand' | 'price' | 'priceNumeric' | 'currency' | 'url' | 'image' | 'description' | 'enriched' | 'enrichedData' | 'finder' | 'catalog'>;
type Detail = { url: string; status: 'verified' | 'unsupported' | 'unavailable' | 'not_product'; product?: ProductDetails };
const cache = new Map<string, { expires: number; detail: Detail }>();
let catalogLookup: Promise<Map<string, SearchResult>> | null = null, catalogLoadedAt = 0;
export function finderCatalogKey(raw: string): string {
  try {
    const url = new URL(raw); url.hostname = finderRetailerHost(url); url.hash = '';
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key) || ['gclid','fbclid','msclkid'].includes(key)) url.searchParams.delete(key);
    url.searchParams.sort(); return url.toString();
  } catch { return ''; }
}
async function catalogDetails(urls: string[]): Promise<void> {
  if (!urls.length) return;
  try {
    if (!catalogLookup || Date.now() - catalogLoadedAt > 15 * 60_000) {
      catalogLoadedAt = Date.now();
      catalogLookup = catalogBrowseService.loadIndex().then(items => new Map(items.map(item => [finderCatalogKey(item.url), item])))
        .catch(error => { catalogLookup = null; throw error; });
    }
    const lookup = await catalogLookup;
    await Promise.all(urls.map(async url => {
      const item = lookup.get(finderCatalogKey(url)); if (!item) return;
      try {
        const full = await catalogBrowseService.getFullProduct(item);
        if (cache.size >= 200) cache.delete(cache.keys().next().value!);
        cache.set(url, { expires: Date.now() + 15 * 60_000, detail: { url, status: 'verified', product: {
          ...full, finder: { status: 'verified', retailer: full.brand, verifiedAt: full.catalog?.collectedAt, detailsSource: 'catalog' },
        } } });
      } catch { /* Continue to the retailer if the exact catalog record cannot hydrate. */ }
    }));
  } catch { /* Discovery still works if the catalog is unavailable. */ }
}

export function isFinderShoppingCandidate(item: Pick<SearchResult, 'url'>): boolean {
  return Boolean(finderDiscoveryUrl(item.url));
}

export function finderSourceName(item: Pick<SearchResult, 'brand' | 'merchant' | 'finder' | 'url'>): string {
  const known = (value?: string) => value?.trim() && !/^(unknown(?: brand)?|n\/a|google_lens|serpapi)$/i.test(value.trim()) ? value.trim() : '';
  return known(item.brand) || known(item.finder?.retailer) || known(item.merchant)
    || (finderDiscoveryUrl(item.url) ? FINDER_STORES[finderRetailerHost(new URL(item.url))] || '' : '');
}
function fallback(item: SearchResult): SearchResult {
  const url = new URL(item.url), retailer = FINDER_STORES[finderRetailerHost(url)] || item.merchant;
  return { ...item, ...(finderRetailerHost(url) === 'hm.com' && (!item.brand || /^unknown/i.test(item.brand)) ? { brand: 'H&M' } : {}),
    finder: { status: 'unavailable', ...(retailer ? { retailer } : {}) } };
}

function merge(item: SearchResult, detail: Detail): SearchResult | null {
  if (!isFinderShoppingCandidate(item)) return null;
  if (detail.status === 'verified' && detail.product) return withProductPhotos({ ...item, ...detail.product, id: item.id, source: 'google_lens' });
  return fallback(item);
}

/** No scraping credentials on-device. The authenticated server reads public PDPs. */
export const finderProductDetailsService = {
  async enrichBatch(items: SearchResult[], signal?: AbortSignal): Promise<Array<SearchResult | null>> {
    if (signal?.aborted) throw new Error('Product check cancelled');
    await catalogDetails(items.filter(item => cache.get(item.url)?.detail.status !== 'verified' || cache.get(item.url)!.expires <= Date.now()).map(item => item.url));
    if (signal?.aborted) throw new Error('Product check cancelled');
    const missing = [...new Set(items.filter(item => !cache.has(item.url) || cache.get(item.url)!.expires <= Date.now()).map(item => item.url))];
    if (missing.length) {
      const { data, error } = await supabase.functions.invoke('finder-product-details', { body: { urls: missing.slice(0, 4) }, signal });
      if (signal?.aborted) throw new Error('Product check cancelled');
      if (error || !data?.success || !Array.isArray(data.results)) throw new Error('Store details could not load. Please try again.');
      for (const detail of data.results as Detail[]) {
        if (!missing.includes(detail.url)) continue;
        if (cache.size >= 200) cache.delete(cache.keys().next().value!);
        cache.set(detail.url, { detail, expires: Date.now() + (detail.status === 'verified' ? 15 * 60_000 : 30_000) });
      }
    }
    return items.map(item => { const detail = cache.get(item.url)?.detail; return detail ? merge(item, detail) : item; });
  },
  async enrich(item: SearchResult, signal?: AbortSignal): Promise<SearchResult> {
    if (!isFinderShoppingCandidate(item)) throw new Error('Please choose an individual item from a store.');
    if (item.finder?.status === 'verified') return item;
    try {
      const [product] = await this.enrichBatch([item], signal);
      return product || fallback(item);
    } catch (error) {
      if (signal?.aborted) throw error;
      return fallback(item);
    }
  },
};
