// supabase/functions/lens-image-search/index.ts
// Reverse image search via SerpAPI Google Lens. Requires a signed-in user and
// meters each search through increment_chat_usage, so lens searches share the
// same daily AI-actions budget as gemini-chat (CHAT_DAILY_MESSAGE_LIMIT,
// default 300).
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { mergeLensMatches } from '../_shared/lensMatchMerge.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);

  try {
    const apiKeys = serpApiKeys();
    const body = await req.json().catch(() => ({}));
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const limit = Math.max(1, Math.min(Number(body.limit) || 24, 40));
    if (!/^https:\/\//.test(imageUrl)) {
      return json({ success: false, error: 'imageUrl must be a public https URL' }, 400);
    }

    const serviceClient = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    const { data: userData, error: userError } = await serviceClient.auth.getUser(token);
    if (userError || !userData?.user?.id) {
      return json({ success: false, code: 'UNAUTHENTICATED', error: 'Sign in to search with a photo.' }, 401);
    }
    const userId = userData.user.id;

    const dailyLimit = Number(Deno.env.get('CHAT_DAILY_MESSAGE_LIMIT') || 300);
    const today = new Date().toISOString().slice(0, 10);
    const { data: count, error: usageError } = await serviceClient
      .rpc('increment_chat_usage', { p_user_id: userId, p_day: today });
    if (usageError) {
      // Metering must never take search down; log and continue.
      console.error('lens usage increment failed:', usageError.message);
    } else if (Number(count) > dailyLimit) {
      return json({
        success: false,
        code: 'CHAT_LIMIT_EXCEEDED',
        error: 'Daily limit reached. Please try again tomorrow.',
      }, 429);
    }

    // Visual matches carry the exact-garment hits (what the Lens "All" tab
    // shows); products carry buyable lookalikes. Run both in parallel and
    // lead with visual so users see the exact item before similar shopping
    // results. Either side failing degrades to the other (failover returns
    // [] when all keys are exhausted).
    const [visualMatches, productMatches] = await Promise.all([
      lensSearchWithFailover(apiKeys, imageUrl, 'visual_matches'),
      lensSearchWithFailover(apiKeys, imageUrl, 'products'),
    ]);
    const matches = mergeLensMatches(visualMatches, productMatches);

    const items = matches
      .map((match) => ({
        title: match.title || '',
        price: match.price?.value || null,
        priceNumeric: typeof match.price?.extracted_value === 'number' ? match.price.extracted_value : null,
        image: match.thumbnail || match.image?.link || match.image || null,
        url: match.link || '',
        merchant: match.source || '',
        source: 'google_lens',
        provider: 'serpapi',
        rating: typeof match.rating === 'number' ? match.rating : null,
        reviewCount: typeof match.reviews === 'number' ? match.reviews : null,
        inStock: typeof match.in_stock === 'boolean' ? match.in_stock : null,
      }))
      .filter((item) => item.url && item.image)
      .slice(0, limit);

    return json({ success: true, data: { items } });
  } catch (error) {
    console.error('lens-image-search failed:', error);
    return json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});

// Some keys in the shared pool can be exhausted accounts that SerpAPI
// black-holes instead of failing fast. Mirror fashion-search: try keys in
// pool order with a short per-key timeout and take the first success.
async function lensSearchWithFailover(
  apiKeys: string[],
  imageUrl: string,
  type: 'products' | 'visual_matches',
) {
  for (const apiKey of apiKeys) {
    const matches = await lensSearch(apiKey, imageUrl, type);
    if (matches !== null) return matches;
  }
  return [];
}

async function lensSearch(apiKey: string, imageUrl: string, type: 'products' | 'visual_matches') {
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_lens');
  url.searchParams.set('url', imageUrl);
  url.searchParams.set('type', type);
  url.searchParams.set('api_key', apiKey);
  try {
    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('SerpAPI lens error:', response.status, detail.slice(0, 300));
      return null;
    }
    const payload = await response.json();
    return Array.isArray(payload?.visual_matches) ? payload.visual_matches : [];
  } catch (error) {
    console.error('SerpAPI lens request failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

function serpApiKeys(): string[] {
  const pool = (Deno.env.get('SERP_API_KEYS') || Deno.env.get('SERP_API_KEY') || Deno.env.get('SERPAPI_KEY') || '')
    .split(',').map((key) => key.trim()).filter(Boolean);
  if (!pool.length) throw new Error('SERP_API_KEYS is not configured');
  return pool;
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
