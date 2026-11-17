import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendExpoPushToUser } from '../_shared/push.ts';
import {
  formatPrice,
  isComparableReading,
  isNotifiablePriceDrop,
  readProductPrice,
  type PriceReading,
} from '../_shared/priceReader.ts';

/**
 * Scheduled price check (pg_cron → pg_net, hourly). Each run takes the
 * least-recently-checked active watches not checked in the last ~20h, reads
 * each distinct product URL once, and notifies users about new lows.
 *
 * Auth: `x-price-watch-secret` (or Bearer) must equal PRICE_WATCH_INTERNAL_SECRET.
 */

const RECHECK_AFTER_MS = 20 * 60 * 60 * 1000;
const PAUSE_AFTER_FAILURES = 14; // ~2 weeks of unreadable pages
const FETCH_CONCURRENCY = 5;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-price-watch-secret',
};

interface WatchRow {
  id: string;
  user_id: string;
  product_url: string;
  title: string | null;
  baseline_price: number | string;
  baseline_currency: string | null;
  read_method: string;
  last_notified_price: number | string | null;
  consecutive_failures: number;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);

  try {
    const expected = requiredEnv('PRICE_WATCH_INTERNAL_SECRET');
    const candidate = req.headers.get('x-price-watch-secret') || parseBearer(req.headers.get('Authorization'));
    if (!candidate || !timingSafeEqual(candidate, expected)) {
      return json({ success: false, error: 'Invalid scheduler secret' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const batchSize = Math.max(1, Math.min(Number(body?.batchSize) || 60, 150));
    const serviceClient = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const dueBefore = new Date(Date.now() - RECHECK_AFTER_MS).toISOString();
    const { data, error } = await serviceClient
      .from('price_watches')
      .select('id, user_id, product_url, title, baseline_price, baseline_currency, read_method, last_notified_price, consecutive_failures')
      .eq('status', 'active')
      .or(`last_checked_at.is.null,last_checked_at.lt.${dueBefore}`)
      .order('last_checked_at', { ascending: true, nullsFirst: true })
      .limit(batchSize);
    if (error) throw new Error(`Failed to load due watches: ${error.message}`);

    const watches = (data ?? []) as WatchRow[];
    const urls = [...new Set(watches.map(w => w.product_url))];
    const readings = new Map<string, PriceReading | null>();
    for (let i = 0; i < urls.length; i += FETCH_CONCURRENCY) {
      const slice = urls.slice(i, i + FETCH_CONCURRENCY);
      const results = await Promise.all(slice.map(url => readProductPrice(url).catch(() => null)));
      slice.forEach((url, k) => readings.set(url, results[k]));
    }

    const summary = { checked: watches.length, urls: urls.length, unreadable: 0, rebaselined: 0, notified: 0 };
    const now = new Date().toISOString();

    for (const watch of watches) {
      const reading = readings.get(watch.product_url) ?? null;

      if (!reading) {
        summary.unreadable++;
        const failures = watch.consecutive_failures + 1;
        await serviceClient.from('price_watches').update({
          last_checked_at: now,
          consecutive_failures: failures,
          status: failures >= PAUSE_AFTER_FAILURES ? 'paused' : 'active',
          updated_at: now,
        }).eq('id', watch.id);
        continue;
      }

      const base = { last_price: reading.price, last_available: reading.available, last_checked_at: now, consecutive_failures: 0, updated_at: now };

      // The store answered in another currency or via another method (IP-based
      // localisation, page change): restart from this reading, never alert.
      if (!isComparableReading({ method: watch.read_method, currency: watch.baseline_currency }, reading)) {
        summary.rebaselined++;
        await serviceClient.from('price_watches').update({
          ...base,
          baseline_price: reading.price,
          baseline_currency: reading.currency,
          read_method: reading.method,
          last_notified_price: null,
        }).eq('id', watch.id);
        continue;
      }

      const baselinePrice = Number(watch.baseline_price);
      const lastNotifiedPrice = watch.last_notified_price == null ? null : Number(watch.last_notified_price);
      const drop = isNotifiablePriceDrop({ baselinePrice, lastNotifiedPrice, currentPrice: reading.price, available: reading.available });

      if (drop) {
        const sent = await sendExpoPushToUser(serviceClient, watch.user_id, {
          ...priceDropMessage(watch.title, baselinePrice, reading),
          preferenceKey: 'priceDrops',
          data: { priceWatchId: watch.id },
        });
        // Only a delivered (or preference-muted) alert counts; a failed send
        // retries on the next run instead of silently burning this low.
        if (sent) {
          summary.notified++;
          await serviceClient.from('price_watches').update({
            ...base,
            last_notified_price: reading.price,
            last_notified_at: now,
          }).eq('id', watch.id);
          continue;
        }
      }

      await serviceClient.from('price_watches').update(base).eq('id', watch.id);
    }

    console.log('price-watch-check summary', summary);
    return json({ success: true, ...summary });
  } catch (error) {
    console.error('price-watch-check failed:', error instanceof Error ? error.message : error);
    return json({ success: false, error: 'Price check failed' }, 500);
  }
});

function priceDropMessage(title: string | null, baselinePrice: number, reading: PriceReading) {
  const name = (title || 'An item you liked').slice(0, 60);
  const percent = Math.round((1 - reading.price / baselinePrice) * 100);
  // Shopify .js readings carry no currency; never print an amount that could be
  // in the wrong currency.
  const body = reading.currency
    ? `Now ${formatPrice(reading.price, reading.currency)} (was ${formatPrice(baselinePrice, reading.currency)}). Want to grab it?`
    : `Down ${percent}% since you liked it. Want to grab it?`;
  return { title: `Price drop: ${name}`, body };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseBearer(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
