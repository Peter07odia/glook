import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { readFinderProduct, type FinderDetail } from '../_shared/finderProduct.ts';

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
const cache = new Map<string, { expires: number; result: Promise<FinderDetail> }>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);
  try {
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return json({ success: false, error: 'Sign in to check product details.' }, 401);
    const text = await req.text();
    if (text.length > 10_000) return json({ success: false, error: 'Request too large' }, 413);
    const body = JSON.parse(text);
    if (!Array.isArray(body.urls) || body.urls.length < 1 || body.urls.length > 4
      || body.urls.some((url: unknown) => typeof url !== 'string' || url.length > 2048)) return json({ success: false, error: 'Send 1–4 product URLs.' }, 400);
    const results = await Promise.all([...new Set<string>(body.urls)].map(url => {
      const existing = cache.get(url);
      if (existing && existing.expires > Date.now()) return existing.result;
      if (cache.size >= 200) cache.delete(cache.keys().next().value!);
      const entry = { expires: Date.now() + 60_000, result: readFinderProduct(url) };
      cache.set(url, entry);
      void entry.result.then(result => { entry.expires = Date.now() + (result.status === 'verified' ? 15 * 60_000 : 30_000); });
      return entry.result;
    }));
    return json({ success: true, results });
  } catch { return json({ success: false, error: 'Product details could not load. Please try again.' }, 500); }
});
