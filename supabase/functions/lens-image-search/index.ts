// supabase/functions/lens-image-search/index.ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);

  try {
    const apiKey = pickSerpApiKey();
    const body = await req.json().catch(() => ({}));
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const limit = Math.max(1, Math.min(Number(body.limit) || 24, 40));
    if (!/^https:\/\//.test(imageUrl)) {
      return json({ success: false, error: 'imageUrl must be a public https URL' }, 400);
    }

    let matches = await lensSearch(apiKey, imageUrl, 'products');
    if (matches.length < 4) {
      const broader = await lensSearch(apiKey, imageUrl, 'visual_matches');
      const seen = new Set(matches.map((m) => m.link));
      matches = [...matches, ...broader.filter((m) => m.link && !seen.has(m.link))];
    }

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

async function lensSearch(apiKey: string, imageUrl: string, type: 'products' | 'visual_matches') {
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_lens');
  url.searchParams.set('url', imageUrl);
  url.searchParams.set('type', type);
  url.searchParams.set('api_key', apiKey);
  const response = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('SerpAPI lens error:', response.status, detail.slice(0, 300));
    return [];
  }
  const payload = await response.json();
  return Array.isArray(payload?.visual_matches) ? payload.visual_matches : [];
}

function pickSerpApiKey(): string {
  const pool = (Deno.env.get('SERP_API_KEYS') || Deno.env.get('SERP_API_KEY') || Deno.env.get('SERPAPI_KEY') || '')
    .split(',').map((key) => key.trim()).filter(Boolean);
  if (!pool.length) throw new Error('SERP_API_KEYS is not configured');
  return pool[Math.floor(Math.random() * pool.length)];
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
