import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isTrackableProductUrl, readProductPrice } from '../_shared/priceReader.ts';

/**
 * Starts watching a liked catalog product for price drops.
 *
 * The baseline is read here, server-side, from the retailer page, so a client
 * can never seed a fake "was" price. Listing and un-watching go straight to the
 * table through RLS (select/delete own rows) and need no function.
 */

const MAX_WATCHES_PER_USER = 100;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = requiredEnv('SUPABASE_URL');
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return json({ success: false, error: 'Authentication required' }, 401);
    }

    const authClient = createClient(supabaseUrl, requiredEnv('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: userError } = await authClient.auth.getUser();
    if (userError || !user) return json({ success: false, error: 'Authentication invalid or expired' }, 401);

    const body = await req.json().catch(() => ({}));
    const productUrl = body?.url;
    if (!isTrackableProductUrl(productUrl)) {
      return json({ success: false, code: 'unsupported_store', error: 'Price tracking is not available for this store yet.' }, 422);
    }

    const serviceClient = createClient(supabaseUrl, requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: existing } = await serviceClient
      .from('price_watches')
      .select('id, baseline_price, baseline_currency, read_method')
      .eq('user_id', user.id)
      .eq('product_url', productUrl)
      .maybeSingle();
    if (existing) {
      await serviceClient.from('price_watches').update({ status: 'active', updated_at: new Date().toISOString() }).eq('id', existing.id);
      return json({ success: true, watch: existing });
    }

    const { count } = await serviceClient
      .from('price_watches')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);
    if ((count ?? 0) >= MAX_WATCHES_PER_USER) {
      return json({ success: false, code: 'limit_reached', error: `You can watch up to ${MAX_WATCHES_PER_USER} items.` }, 409);
    }

    const reading = await readProductPrice(productUrl);
    if (!reading) {
      return json({ success: false, code: 'price_unreadable', error: 'We could not read this item\'s price right now.' }, 422);
    }

    const now = new Date().toISOString();
    const { data: watch, error } = await serviceClient
      .from('price_watches')
      .insert({
        user_id: user.id,
        product_url: productUrl,
        product_id: text(body.productId, 200),
        title: text(body.title, 300),
        image_url: text(body.image, 2048),
        retailer: text(body.retailer, 80),
        baseline_price: reading.price,
        baseline_currency: reading.currency,
        read_method: reading.method,
        last_price: reading.price,
        last_available: reading.available,
        last_checked_at: now,
      })
      .select('id, baseline_price, baseline_currency, read_method')
      .single();
    if (error) throw new Error(`Failed to save price watch: ${error.message}`);

    return json({ success: true, watch });
  } catch (error) {
    console.error('price-watch failed:', error instanceof Error ? error.message : error);
    return json({ success: false, error: 'Could not start tracking this price.' }, 500);
  }
});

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
