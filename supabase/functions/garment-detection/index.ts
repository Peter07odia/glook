/**
 * Garment Detection Edge Function
 *
 * Takes a fashion image URL, asks Gemini Vision to identify each visible
 * garment, and returns normalized bounding boxes that the client renders
 * as hotspot dots on the Discover feed.
 *
 * Results are cached in the `image_hotspots` Supabase table keyed by a
 * SHA-256 of the image URL. The first user to view an image pays the
 * detection cost; every subsequent viewer gets it instantly. The table
 * is intentionally global (not per-user) since outfit detections are
 * identity-free and identical for everyone.
 *
 * Accepts either { imageUrl: string } or { imageUrls: string[] } for
 * batched pre-compute.
 */
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = [
  'https://colorsoflife.app',
  'https://www.colorsoflife.app',
  'https://glook.store',
  'https://www.glook.store',
  'colorsoflife://',
  'exp://192.168',
  'http://localhost:8081',
];

function getCorsHeaders(origin: string | null): Record<string, string> {
  const isAllowed =
    origin &&
    ALLOWED_ORIGINS.some((allowed) => {
      if (allowed.includes('192.168')) return origin.startsWith('exp://192.168');
      return origin === allowed || origin.startsWith(allowed);
    });
  return {
    'Access-Control-Allow-Origin': isAllowed && origin ? origin : 'https://colorsoflife.app',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Credentials': 'true',
  };
}

type Bbox = { x: number; y: number; w: number; h: number };
type Hotspot = {
  label: string;
  bbox: Bbox;
  description: string;
  confidence: number;
  kind: 'piece' | 'set';
  members?: string[];
  detectionVersion: number;
};

const DETECTION_MODEL =
  Deno.env.get('GEMINI_DETECTION_MODEL')?.trim() || 'gemini-2.5-flash';
const DETECTOR_VERSION = 2;
const CONFIDENCE_FLOOR = 0.4;
const MAX_HOTSPOTS_PER_IMAGE = 5;

/** SHA-256 of a string → hex. Used as the primary key for the cache table. */
async function sha256Hex(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const bytes = Array.from(new Uint8Array(digest));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Hostname allowlist for caller-supplied URLs.
 *
 * The function fetches whatever URL the client posts, so an unbounded
 * input is an SSRF surface. We restrict to the SerpAPI image proxy
 * (where Discover lifestyle imagery comes from) and to common fashion
 * retailer CDNs whose imagery already appears in SerpAPI Shopping
 * results. If you reuse this function for new image sources, add the
 * domain here explicitly rather than removing the check.
 */
const ALLOWED_IMAGE_HOSTS = [
  'serpapi.com',
  'encrypted-tbn0.gstatic.com',
  'encrypted-tbn1.gstatic.com',
  'encrypted-tbn2.gstatic.com',
  'encrypted-tbn3.gstatic.com',
  'media-amazon.com',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'cdn.shopify.com',
  'images.asos-media.com',
  'i.pinimg.com',
  'i5.walmartimages.com',
  'lp2.hm.com',
  'static.zara.net',
  'cdn-images.farfetch-contents.com',
];

function isAllowedImageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_IMAGE_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`),
    );
  } catch {
    return false;
  }
}

/** Fetch remote image bytes → base64. Chunked to avoid stack overflows. */
async function urlToBase64(url: string): Promise<{ data: string; mimeType: string }> {
  if (!isAllowedImageUrl(url)) {
    throw new Error(`Image host not in allowlist: ${url}`);
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`);
  const mimeType = res.headers.get('content-type') || 'image/jpeg';
  const buf = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < buf.length; i += chunkSize) {
    const chunk = buf.subarray(i, Math.min(i + chunkSize, buf.length));
    binary += String.fromCharCode(...chunk);
  }
  return { data: btoa(binary), mimeType };
}

const DETECTION_PROMPT = `You are a fashion garment detector. Look at this outfit photo and return a JSON object listing every distinct garment a shopper might want to try on or buy.

Return ONLY this JSON shape, no prose:
{
  "hotspots": [
    {
      "label": "set" | "blazer" | "shirt" | "top" | "t-shirt" | "sweater" | "jacket" | "coat" | "pants" | "jeans" | "trousers" | "shorts" | "skirt" | "dress" | "shoes" | "boots" | "sneakers" | "bag" | "hat" | "accessory",
      "kind": "piece" | "set",
      "members": ["top", "skirt"],
      "description": "<short shop-similar query, e.g. 'beige linen blazer with peak lapels'>",
      "bbox": { "x": <0..1>, "y": <0..1>, "w": <0..1>, "h": <0..1> },
      "confidence": <0..1>
    }
  ]
}

Rules:
- bbox coordinates are normalized to the image (0,0 = top-left; x+w and y+h must be ≤ 1).
- Emit kind "set" with label "set" only for an explicitly coordinated multi-piece set sold or worn together (for example a matching knit top and skirt). Put member garment labels in "members" and use one union bbox around all set pieces.
- An ordinary styled outfit of separate garments is not a set. Emit each piece separately.
- When a coordinated set is emitted, do not emit its overlapping member pieces separately.
- Return at most 5 garments, picking the most visually prominent.
- Skip body parts, faces, and background props.
- If no garments are visible, return { "hotspots": [] }.`;

async function callGeminiDetection(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
): Promise<Hotspot[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${DETECTION_MODEL}:generateContent`;
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: DETECTION_PROMPT },
          { inlineData: { mimeType, data: imageBase64 } },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['TEXT'],
      responseMimeType: 'application/json',
      temperature: 0.2,
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const json = await res.json();
  if (!res.ok) {
    console.error('❌ Gemini detection error:', json);
    throw new Error(json.error?.message || `Gemini detection error: ${res.status}`);
  }

  const text =
    json.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => typeof p.text === 'string')
      ?.text ?? '';
  if (!text) return [];

  let parsed: { hotspots?: Hotspot[] };
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    console.warn('⚠️ Failed to parse detection JSON:', text.slice(0, 200));
    return [];
  }

  const hotspots = Array.isArray(parsed.hotspots) ? parsed.hotspots : [];
  const normalized = hotspots
    .filter((h) => h && h.bbox && typeof h.label === 'string')
    .filter((h) => {
      const { x, y, w, h: bh } = h.bbox;
      return (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(w) &&
        Number.isFinite(bh) &&
        x >= 0 && y >= 0 && w > 0 && bh > 0 &&
        x + w <= 1.001 && y + bh <= 1.001
      );
    })
    .filter((h) => (h.confidence ?? 1) >= CONFIDENCE_FLOOR)
    .slice(0, MAX_HOTSPOTS_PER_IMAGE)
    .map((h) => ({
      label: h.kind === 'set' || h.label.toLowerCase() === 'set' ? 'set' : h.label.toLowerCase(),
      description: h.description || h.label,
      bbox: {
        x: Math.max(0, Math.min(1, h.bbox.x)),
        y: Math.max(0, Math.min(1, h.bbox.y)),
        w: Math.max(0, Math.min(1, h.bbox.w)),
        h: Math.max(0, Math.min(1, h.bbox.h)),
      },
      confidence: h.confidence ?? 1,
      kind: h.kind === 'set' || h.label.toLowerCase() === 'set' ? 'set' as const : 'piece' as const,
      members: h.kind === 'set' && Array.isArray(h.members)
        ? h.members.filter((member): member is string => typeof member === 'string').map((member) => member.toLowerCase())
        : undefined,
      detectionVersion: DETECTOR_VERSION,
    }));

  const setBoxes = normalized.filter((hotspot) => hotspot.kind === 'set');
  return normalized.filter((hotspot) => (
    hotspot.kind === 'set' ||
    !setBoxes.some((set) => overlapRatio(hotspot.bbox, set.bbox) >= 0.5)
  ));
}

function overlapRatio(piece: Bbox, set: Bbox): number {
  const left = Math.max(piece.x, set.x);
  const top = Math.max(piece.y, set.y);
  const right = Math.min(piece.x + piece.w, set.x + set.w);
  const bottom = Math.min(piece.y + piece.h, set.y + set.h);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const pieceArea = piece.w * piece.h;
  return pieceArea > 0 ? intersection / pieceArea : 0;
}

interface DetectionRequest {
  imageUrl?: string;
  imageUrls?: string[];
}

interface DetectionRecord {
  imageUrl: string;
  hotspots: Hotspot[];
  fromCache: boolean;
  detectorVersion: number;
}

async function detectForImage(
  imageUrl: string,
  apiKey: string,
  supabase: ReturnType<typeof createClient>,
): Promise<DetectionRecord> {
  // Reject disallowed hosts before any work — and crucially, do NOT
  // write an empty cache row for them. Otherwise an allowlist update
  // later would still see the bad URL as "already detected, no hotspots."
  if (!isAllowedImageUrl(imageUrl)) {
    console.warn('🚫 Skipping URL not in allowlist:', imageUrl);
    return { imageUrl, hotspots: [], fromCache: false, detectorVersion: DETECTOR_VERSION };
  }

  const hash = await sha256Hex(imageUrl);

  // 1. Cache lookup
  const { data: cached, error: cacheErr } = await supabase
    .from('image_hotspots')
    .select('hotspots, detector_version')
    .eq('image_url_hash', hash)
    .maybeSingle();

  if (!cacheErr && cached?.hotspots && cached.detector_version >= DETECTOR_VERSION) {
    return {
      imageUrl,
      hotspots: cached.hotspots as Hotspot[],
      fromCache: true,
      detectorVersion: cached.detector_version,
    };
  }

  // 2. Run detection. Track whether detection actually succeeded so we
  // only persist empty arrays when Gemini truly returned zero garments,
  // not when fetch/network failed (which we want to retry next time).
  let hotspots: Hotspot[] = [];
  let detectionSucceeded = false;
  try {
    const { data: imgB64, mimeType } = await urlToBase64(imageUrl);
    hotspots = await callGeminiDetection(apiKey, imgB64, mimeType);
    detectionSucceeded = true;
  } catch (err) {
    console.error('❌ Detection failed for', imageUrl, err);
  }

  // Skip cache write on transient failures — let the next request retry.
  if (!detectionSucceeded) {
    return { imageUrl, hotspots: [], fromCache: false, detectorVersion: DETECTOR_VERSION };
  }

  // 3. Persist (even empty results, to avoid re-detecting failures)
  const { error: writeErr } = await supabase.from('image_hotspots').upsert(
    {
      image_url_hash: hash,
      image_url: imageUrl,
      hotspots,
      detector_version: DETECTOR_VERSION,
    },
    { onConflict: 'image_url_hash' },
  );
  if (writeErr) console.warn('⚠️ image_hotspots upsert failed:', writeErr.message);

  return { imageUrl, hotspots, fromCache: false, detectorVersion: DETECTOR_VERSION };
}

serve(async (req) => {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 },
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? supabaseAnonKey;

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: userErr } = await authClient.auth.getUser();
    if (userErr || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication invalid or expired' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 },
      );
    }

    // Service-role client for cache table read/write — the table is global, so
    // we bypass per-user RLS for reads and inserts.
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const geminiApiKey =
      Deno.env.get('GEMINI_API_KEY') ||
      Deno.env.get('EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY');
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({ success: false, error: 'GEMINI_API_KEY not configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 },
      );
    }

    const body: DetectionRequest = await req.json();
    const urls = body.imageUrls?.length
      ? body.imageUrls
      : body.imageUrl
        ? [body.imageUrl]
        : [];
    if (!urls.length) {
      return new Response(
        JSON.stringify({ success: false, error: 'imageUrl or imageUrls required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 },
      );
    }

    // Cap per-request batch so a runaway client can't fan out an unbounded
    // number of Gemini calls. Anything beyond is silently truncated; the
    // client should chunk if it needs more.
    const MAX_BATCH = 24;
    const work = urls.slice(0, MAX_BATCH);

    const results = await Promise.all(
      work.map((u) => detectForImage(u, geminiApiKey, adminClient)),
    );

    return new Response(
      JSON.stringify({
        success: true,
        results,
        cacheHits: results.filter((r) => r.fromCache).length,
        cacheMisses: results.filter((r) => !r.fromCache).length,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('❌ garment-detection error:', err);
    return new Response(
      JSON.stringify({ success: false, error: (err as Error).message || 'Unknown error' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 },
    );
  }
});
