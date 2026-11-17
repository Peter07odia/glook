// supabase/functions/lens-image-search/index.ts
// Reverse image search via SerpAPI Google Lens. Requires a signed-in user and
// meters each search through increment_chat_usage, so lens searches share the
// same daily AI-actions budget as gemini-chat (CHAT_DAILY_MESSAGE_LIMIT,
// default 300).
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { combineLensResults, fetchLensMatches } from '../_shared/lensProvider.ts';
import { finderMoney } from '../_shared/finderMoney.ts';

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
    const limit = Math.max(1, Math.min(Number(body.limit) || 80, 100));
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

    // The retired products tab must not consume requests or hide exact-image sources.
    const [exact, visual] = await Promise.all([
      fetchLensMatches(apiKeys, imageUrl, 'exact_matches'),
      fetchLensMatches(apiKeys, imageUrl, 'visual_matches'),
    ]);
    if (exact.status === 'unavailable' && visual.status === 'unavailable') {
      return json({ success: false, error: 'Photo search is temporarily unavailable. Please try again.' }, 503);
    }
    const matches = combineLensResults(exact.matches, visual.matches);

    const items = matches
      .map((match) => ({
        title: match.title || '',
        ...finderMoney(match.price),
        image: match.thumbnail || match.image?.link || match.image || null,
        url: match.link || '',
        merchant: match.source || '',
        source: 'google_lens',
        provider: 'serpapi',
        finderMatchType: match.finderMatchType,
        rating: typeof match.rating === 'number' ? match.rating : null,
        reviewCount: typeof match.reviews === 'number' ? match.reviews : null,
        inStock: typeof match.in_stock === 'boolean' ? match.in_stock : null,
      }))
      .filter((item) => item.url && item.image)
      .slice(0, limit);

    return json({ success: true, data: { items, counts: { exact: exact.matches.length, visual: visual.matches.length },
      partial: exact.status === 'unavailable' || visual.status === 'unavailable' } });
  } catch (error) {
    console.error('lens-image-search failed:', error);
    return json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});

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
