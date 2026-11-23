import { supabase } from '../lib/supabase';
import type { SearchResult } from './search/GoogleSearchService';
// Pure shared model; no Deno APIs or server secrets enter the mobile bundle.
import { bestOffer, type ColorOption, type ShoppingProductDetails } from '../../supabase/functions/_shared/shoppingProductDetails';

export type ShoppingDetailsOutcome =
  | { status: 'ok'; details: ShoppingProductDetails }
  | { status: 'expired' | 'unavailable' | 'limit' | 'skipped' };

const MEMORY_LIMIT = 100;
const memory = new Map<string, Promise<ShoppingDetailsOutcome>>();

/** Only HasData-issued tokens can be looked up; SerpAPI tokens are always rejected. */
export function canLookUpShoppingDetails(item: Pick<SearchResult, 'provider' | 'immersiveProductPageToken' | 'source'>): boolean {
  return item.provider === 'hasdata' && item.source === 'google_shopping' && Boolean(item.immersiveProductPageToken);
}

/**
 * Fold the lookup into the card: Shop opens the store with the lowest total,
 * the gallery gains the product photos, and the offers ride along for the
 * store list. The card's own photo stays first so the preview does not jump.
 */
export function applyShoppingDetails(item: SearchResult, details: ShoppingProductDetails, options: { colorView?: boolean } = {}): SearchResult {
  const best = bestOffer(details.offers);
  // A picked colour shows its own photos; the card's photo is the old colour.
  const images = [...new Set([options.colorView ? undefined : item.image, ...details.photos].filter((url): url is string => Boolean(url)))];
  const colorOptions = details.colors ?? item.enrichedData?.colorOptions;
  return {
    ...item,
    ...(best ? { url: best.link, price: best.total || best.price, merchant: best.store, siteName: best.store } : {}),
    brand: details.brand || item.brand,
    description: details.description || item.description,
    enriched: true,
    ...(options.colorView && images[0] ? { image: images[0] } : {}),
    enrichedData: { ...item.enrichedData, images, offers: details.offers, ...(colorOptions ? { colorOptions } : {}) },
  };
}

/**
 * Open another colour of a web product: look it up (cached per colour) and
 * return the product as that colour, or the lookup's status when it failed.
 */
export async function openColorOption(product: SearchResult, option: ColorOption): Promise<SearchResult | Exclude<ShoppingDetailsOutcome['status'], 'ok'>> {
  const baseId = product.id.split('~color~')[0];
  const variant: SearchResult = {
    ...product, id: `${baseId}~color~${option.name}`, provider: 'hasdata', source: 'google_shopping',
    immersiveProductPageToken: option.token,
  };
  const outcome = await shoppingProductDetailsService.fetch(variant);
  if (outcome.status !== 'ok') return outcome.status;
  const enriched = applyShoppingDetails(variant, outcome.details, { colorView: true });
  // Keep the full colour list even if this colour's own lookup lists fewer.
  const colorOptions = product.enrichedData?.colorOptions ?? enriched.enrichedData?.colorOptions;
  return { ...enriched, enrichedData: { ...enriched.enrichedData!, colorOptions, selectedColor: option.name } };
}

async function request(token: string): Promise<ShoppingDetailsOutcome> {
  const { data, error } = await supabase.functions.invoke('shopping-product-details', { body: { token } });
  if (error || !data || typeof data.status !== 'string') return { status: 'unavailable' };
  if (data.status === 'ok' && data.details && Array.isArray(data.details.offers)) {
    return { status: 'ok', details: data.details as ShoppingProductDetails };
  }
  return { status: ['expired', 'limit'].includes(data.status) ? data.status : 'unavailable' };
}

export const shoppingProductDetailsService = {
  /** One request per product per session; failures are forgotten so a later open can retry. */
  async fetch(item: SearchResult): Promise<ShoppingDetailsOutcome> {
    if (!canLookUpShoppingDetails(item)) return { status: 'skipped' };
    const token = item.immersiveProductPageToken!;
    let pending = memory.get(token);
    if (!pending) {
      if (memory.size >= MEMORY_LIMIT) memory.delete(memory.keys().next().value!);
      pending = request(token).catch((): ShoppingDetailsOutcome => ({ status: 'unavailable' }));
      memory.set(token, pending);
      void pending.then(outcome => { if (outcome.status !== 'ok') memory.delete(token); });
    }
    return pending;
  },
};
