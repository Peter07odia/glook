import { supabase } from '../lib/supabase';
// Pure shared rule (no Deno APIs); the same list the price-watch function enforces.
import { isTrackableProductUrl } from '../../supabase/functions/_shared/priceReader';

/**
 * Price-drop watches for liked catalog products.
 *
 * Starting a watch goes through the `price-watch` Edge Function, which reads
 * the baseline price from the retailer page server-side. Listing and stopping
 * use the table directly (RLS: users read/delete only their own rows).
 */

export interface PriceWatch {
  id: string;
  productUrl: string;
  productId: string | null;
  title: string | null;
  imageUrl: string | null;
  retailer: string | null;
  baselinePrice: number;
  baselineCurrency: string | null;
  lastPrice: number | null;
  status: 'active' | 'paused';
}

export interface WatchableProduct {
  id?: string;
  title?: string;
  image?: string;
  url?: string;
  catalog?: { retailer?: string } | null;
}

export type StartWatchFailureCode = 'unsupported_store' | 'price_unreadable' | 'limit_reached' | 'auth' | 'error';

export interface StartWatchResult {
  ok: boolean;
  watch?: Pick<PriceWatch, 'id' | 'baselinePrice' | 'baselineCurrency'>;
  code?: StartWatchFailureCode;
  message?: string;
}

// Not in the generated Database types until they are regenerated after the migration.
const table = () => (supabase as any).from('price_watches');

/**
 * The bell shows for any product link on a store the price checker can read.
 * The same host rule runs server-side, so the button never offers a watch the
 * server would refuse. It does not need the catalog field: likes from chat,
 * Search, or saved before likes stored it, have the link but no catalog.
 */
export function canWatchPrice(product: WatchableProduct | null | undefined): boolean {
  return isTrackableProductUrl(product?.url);
}

function mapRow(row: any): PriceWatch {
  return {
    id: row.id,
    productUrl: row.product_url,
    productId: row.product_id ?? null,
    title: row.title ?? null,
    imageUrl: row.image_url ?? null,
    retailer: row.retailer ?? null,
    baselinePrice: Number(row.baseline_price),
    baselineCurrency: row.baseline_currency ?? null,
    lastPrice: row.last_price == null ? null : Number(row.last_price),
    status: row.status === 'paused' ? 'paused' : 'active',
  };
}

class PriceWatchService {
  async listWatches(): Promise<PriceWatch[]> {
    const { data, error } = await table()
      .select('id, product_url, product_id, title, image_url, retailer, baseline_price, baseline_currency, last_price, status')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  }

  async getWatch(id: string): Promise<PriceWatch | null> {
    const { data, error } = await table()
      .select('id, product_url, product_id, title, image_url, retailer, baseline_price, baseline_currency, last_price, status')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapRow(data) : null;
  }

  async startWatch(product: WatchableProduct): Promise<StartWatchResult> {
    if (!canWatchPrice(product)) {
      return { ok: false, code: 'unsupported_store', message: 'Price tracking is not available for this item.' };
    }
    const { data, error } = await supabase.functions.invoke('price-watch', {
      body: {
        url: product.url,
        productId: product.id,
        title: product.title,
        image: product.image,
        retailer: product.catalog?.retailer,
      },
    });
    if (data?.success && data.watch) {
      return {
        ok: true,
        watch: {
          id: data.watch.id,
          baselinePrice: Number(data.watch.baseline_price),
          baselineCurrency: data.watch.baseline_currency ?? null,
        },
      };
    }
    // Non-2xx responses arrive as `error` with the JSON body on error.context.
    let payload: any = data;
    if (!payload && error && (error as any).context?.json) {
      payload = await (error as any).context.json().catch(() => null);
    }
    const status = (error as any)?.context?.status;
    const code = status === 401 ? 'auth' : payload?.code ?? 'error';
    return {
      ok: false,
      code,
      message: payload?.error || 'Could not start tracking this price. Please try again.',
    };
  }

  async stopWatch(productUrl: string): Promise<void> {
    const { error } = await table().delete().eq('product_url', productUrl);
    if (error) throw error;
  }
}

export const priceWatchService = new PriceWatchService();
