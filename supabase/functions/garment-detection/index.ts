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
 * Accepts { imageUrl }, { imageUrls }, or { sources } for rolling client
 * compatibility and batched pre-compute.
 */
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { extractGarmentDetectionImageUrls } from '../../../shared/garmentDetectionRequest.ts';
import { runDetectionBatch, withTimeout } from './requestLimits.ts';
import {
  DETECTOR_VERSION,
  getAccessoryRefinementCandidates,
  mergeAccessoryRefinementResults,
  normalizeDetectedHotspots,
  normalizePoseInstruction,
  type DetectedHotspot,
} from './detectionModel.ts';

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

type Hotspot = DetectedHotspot;

// gemini-3.5-flash locates garments far better than 2.5 (measured 2026-11-22 on a
// layered coat outfit: on-item points for coat, set, both shoes and socks) at
// ~4s with minimal thinking.
const DETECTION_MODEL =
  Deno.env.get('GEMINI_DETECTION_MODEL')?.trim() || 'gemini-3.5-flash';

/** Keep detection fast: no thinking on 2.5 Flash, minimal on Gemini 3+. */
function detectionThinkingConfig(model: string): Record<string, unknown> {
  if (/^gemini-2\.5-flash(?:-|$)/.test(model)) return { thinkingConfig: { thinkingBudget: 0 } };
  if (/^gemini-[3-9]/.test(model)) return { thinkingConfig: { thinkingLevel: 'minimal' } };
  return {};
}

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
    if (u.username || u.password) return false;
    // Finder uploads to this project's public search bucket. Other projects,
    // buckets, signed URLs, and encoded path traversal remain disallowed.
    const projectUrl = Deno.env.get('SUPABASE_URL');
    const searchPrefix = '/storage/v1/object/public/search-images/';
    if (projectUrl && u.origin === new URL(projectUrl).origin && u.pathname.startsWith(searchPrefix)) {
      const parts = u.pathname.slice(searchPrefix.length).split('/').map(decodeURIComponent);
      return parts.length >= 2 && parts.every(part => part && part !== '.' && part !== '..' && !/[\\/]/.test(part));
    }
    const host = u.hostname.toLowerCase();
    return ALLOWED_IMAGE_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`),
    );
  } catch {
    return false;
  }
}

/** Fetch remote image bytes → base64. Chunked to avoid stack overflows. */
async function urlToBase64(url: string, signal: AbortSignal): Promise<{ data: string; mimeType: string }> {
  if (!isAllowedImageUrl(url)) {
    throw new Error(`Image host not in allowlist: ${url}`);
  }
  const { buf, mimeType } = await withTimeout('Image download', 8000, async (downloadSignal) => {
    const res = await fetch(url, { signal: downloadSignal });
    if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`);
    return {
      mimeType: res.headers.get('content-type') || 'image/jpeg',
      buf: new Uint8Array(await res.arrayBuffer()),
    };
  }, signal);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < buf.length; i += chunkSize) {
    const chunk = buf.subarray(i, Math.min(i + chunkSize, buf.length));
    binary += String.fromCharCode(...chunk);
  }
  return { data: btoa(binary), mimeType };
}

const DETECTION_PROMPT = `You are a fashion garment detector. Look at this outfit photo and return a JSON object listing EVERY item the person is wearing or carrying, so a shopper can recreate the complete look.

Return ONLY this JSON shape, no prose:
{
  "hotspots": [
    {
      "label": "set" | "blazer" | "shirt" | "blouse" | "top" | "t-shirt" | "sweater" | "cardigan" | "vest" | "jacket" | "coat" | "pants" | "jeans" | "trousers" | "shorts" | "skirt" | "dress" | "shoes" | "boots" | "sneakers" | "sandals" | "bag" | "hat" | "belt" | "sunglasses" | "tie" | "scarf" | "watch" | "jewelry" | "accessory",
      "kind": "piece" | "set",
      "members": ["top", "skirt"],
      "description": "<short shop-similar query, e.g. 'beige linen blazer with peak lapels'>",
      "box_2d": [ymin, xmin, ymax, xmax],
      "point": [y, x],
      "confidence": <0..1>
    }
  ]
}

Coordinates:
- "box_2d" and "point" are integers on a 0-1000 grid over the image (0,0 = top-left; 1000,1000 = bottom-right). Order is y before x.
- "point" must sit on the item's own visible fabric or material, in its largest clearly visible area — never on skin, background, or another garment layered on top of or underneath it. For an open coat or jacket, put it on a lapel, sleeve or panel of the coat itself.

Rules:
- Be complete. Include every worn layer separately, even when partly covered: a shirt or t-shirt visible only at the collar, cuffs or hem under a cardigan, vest, sweater or jacket is its own item.
- Always include footwear when any part of it is visible, and neckwear such as ties and scarves.
- A pair is ONE item: both shoes, both socks, both gloves or both earrings get a single entry whose box_2d encloses the pair. Never list the left and right separately.
- Include carried bags, and accessories such as hats, sunglasses, belts and watches, when clearly visible.
- Use "vest" for sleeveless outer layers (puffer, utility, workwear, tailored waistcoats) and "cardigan" for button or open-front knits.
- Every box_2d must tightly enclose only the visible pixels of that item. Do not use a person's face, head, neck, torso, or an entire outfit as an item's box. For a partly covered under-layer, enclose only its visible parts.
- For sunglasses, enclose only the lenses and frame at eye level. Exclude hair, forehead, cheeks, nose, mouth, ears, and neck.
- For scarves, ties, necklaces, and other neck accessories, enclose only the visible accessory material. Exclude the neck, shirt, collar, jacket, and face.
- Emit kind "set" with label "set" only for an explicitly coordinated multi-piece set sold or worn together (for example a matching knit top and skirt). Put member garment labels in "members" and use one union box_2d around all set pieces.
- An ordinary styled outfit of separate garments is not a set. Emit each piece separately.
- When a coordinated set is emitted, do not emit its overlapping member pieces separately.
- Never return a box that covers the whole photo; if an item is that large, box only the item's own visible extent.
- Socks and tights are "accessory" items; list them after garments and footwear.
- Return at most 10 items. If there are more, keep garments and footwear before small accessories.
- Skip body parts, faces, and background props that are not worn or carried.
- If no garments are visible, return { "hotspots": [] }.`;

/** Text pose for the try-on generator (its poseDirective accepts up to 300 characters). */
const POSE_PROMPT = `Describe the body pose of the main person in this photo as one instruction for posing a fashion model the same way.

Return ONLY this JSON shape, no prose: { "pose": "<instruction>" } or { "pose": null } if no person is visible.

The instruction must:
- be under 260 characters;
- cover stance and weight, leg position, both arms and hands, torso angle, head direction and gaze, and framing (full body, three-quarter, etc.);
- describe only the pose. Never mention clothing, colors, accessories, identity, face, hair, skin, body shape, or the background.`;

function buildAccessoryRefinementPrompt(candidates: Hotspot[]): string {
  const requested = candidates.map(({ label, description, bbox }) => ({
    label,
    description,
    previous_box_2d: [bbox.y, bbox.x, bbox.y + bbox.h, bbox.x + bbox.w].map((n) => Math.round(n * 1000)),
  }));

  return `You are refining small fashion-accessory locations in an outfit photo.

Candidates from an earlier pass:
${JSON.stringify(requested)}

Return ONLY this JSON shape, no prose:
{
  "hotspots": [
    {
      "label": "<exact candidate label>",
      "kind": "piece",
      "description": "<exact candidate description>",
      "box_2d": [ymin, xmin, ymax, xmax],
      "point": [y, x],
      "confidence": <0..1>
    }
  ]
}

box_2d and point are integers on a 0-1000 grid over the image, y before x. The point sits on the item itself.

For each candidate, visually locate that item again and redraw a tight bounding box around only the item itself. Ignore the previous box when it conflicts with the visible pixels.
- Sunglasses: include only lenses and frame at eye level; exclude all other face and head pixels.
- Neck accessories: include only scarf, tie, necklace, or accessory material; exclude skin, shirt, collar, jacket, and face.
- Belts and jewelry: include only the visible item.
- Preserve each candidate's label and description exactly.
- If a candidate is not clearly visible, omit it instead of guessing.`;
}

async function requestGeminiHotspots(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
  prompt: string,
  signal: AbortSignal,
  timeoutMs = 18000,
): Promise<Hotspot[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${DETECTION_MODEL}:generateContent`;
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: imageBase64 } },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['TEXT'],
      responseMimeType: 'application/json',
      temperature: 0,
      // Bounded visual extraction: get the JSON directly, not a long reasoning pass.
      ...detectionThinkingConfig(DETECTION_MODEL),
    },
  };

  const { json, ok, status } = await withTimeout('Gemini detection', timeoutMs, async (geminiSignal) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: geminiSignal,
    });
    return { json: await res.json(), ok: res.ok, status: res.status };
  }, signal);
  if (!ok) {
    console.error('❌ Gemini detection error:', json);
    throw new Error(json.error?.message || `Gemini detection error: ${status}`);
  }

  const text =
    json.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => typeof p.text === 'string')
      ?.text ?? '';
  if (!text) throw new Error('Gemini detection returned no JSON');

  let parsed: { hotspots?: Parameters<typeof normalizeDetectedHotspots>[0] };
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    console.warn('⚠️ Failed to parse detection JSON:', text.slice(0, 200));
    throw new Error('Gemini detection returned invalid JSON');
  }

  if (!Array.isArray(parsed.hotspots)) throw new Error('Gemini detection omitted hotspots');

  return normalizeDetectedHotspots(Array.isArray(parsed.hotspots) ? parsed.hotspots : []);
}

/** One uncached Gemini call: the photo's pose as text, or null. */
async function describePose(apiKey: string, imageUrl: string, signal: AbortSignal): Promise<string | null> {
  const { data, mimeType } = await urlToBase64(imageUrl, signal);
  const payload = {
    contents: [{ role: 'user', parts: [{ text: POSE_PROMPT }, { inlineData: { mimeType, data } }] }],
    generationConfig: {
      responseModalities: ['TEXT'],
      responseMimeType: 'application/json',
      temperature: 0,
      ...detectionThinkingConfig(DETECTION_MODEL),
    },
  };
  const json = await withTimeout('Gemini pose', 12000, async (geminiSignal) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${DETECTION_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: geminiSignal,
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message || `Gemini pose error: ${res.status}`);
    return body;
  }, signal);
  const text = json.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => typeof p.text === 'string')?.text ?? '';
  try {
    return normalizePoseInstruction(JSON.parse(text));
  } catch {
    return null;
  }
}

async function callGeminiDetection(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
  signal: AbortSignal,
  deadlineAt: number,
): Promise<Hotspot[]> {
  const initial = await requestGeminiHotspots(
    apiKey,
    imageBase64,
    mimeType,
    DETECTION_PROMPT,
    signal,
  );
  const candidates = getAccessoryRefinementCandidates(initial);
  if (candidates.length === 0) return initial;
  // Keep the successful first pass if there is no time for optional refinement.
  // Reserve enough time to attempt the cache write and return the response.
  const refinementBudgetMs = Math.min(6000, deadlineAt - Date.now() - 2000);
  if (refinementBudgetMs < 500) return initial;

  try {
    const refinement = await requestGeminiHotspots(
      apiKey,
      imageBase64,
      mimeType,
      buildAccessoryRefinementPrompt(candidates),
      signal,
      refinementBudgetMs,
    );
    return mergeAccessoryRefinementResults(initial, refinement);
  } catch (error) {
    console.warn('⚠️ Accessory refinement failed; using initial detections', error);
    return initial;
  }
}

interface DetectionRecord {
  imageUrl: string;
  hotspots: Hotspot[];
  fromCache: boolean;
  detectorVersion: number;
  retryable?: boolean;
  error?: string;
}

async function detectForImage(
  imageUrl: string,
  apiKey: string,
  supabase: SupabaseClient,
  signal: AbortSignal,
  deadlineAt: number,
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
    .abortSignal(signal)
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
  let failureMessage: string | undefined;
  try {
    const { data: imgB64, mimeType } = await urlToBase64(imageUrl, signal);
    hotspots = await callGeminiDetection(apiKey, imgB64, mimeType, signal, deadlineAt);
    detectionSucceeded = true;
  } catch (err) {
    failureMessage = err instanceof Error ? err.message : 'Detection failed';
    console.error('❌ Detection failed for', imageUrl, err);
  }

  // Skip cache write on transient failures — let the next request retry.
  if (!detectionSucceeded) {
    return { imageUrl, hotspots: [], fromCache: false, detectorVersion: DETECTOR_VERSION,
      retryable: true, error: failureMessage };
  }

  // 3. Persist (even empty results, to avoid re-detecting failures)
  if (signal.aborted) throw new Error('Detection batch deadline reached before cache write');
  try {
    const { error: writeErr } = await withTimeout('Detection cache write', 1500, (writeSignal) =>
      supabase.from('image_hotspots').upsert(
        {
          image_url_hash: hash,
          image_url: imageUrl,
          hotspots,
          detector_version: DETECTOR_VERSION,
        },
        { onConflict: 'image_url_hash' },
      ).abortSignal(writeSignal), signal,
    );
    if (writeErr) console.warn('⚠️ image_hotspots upsert failed:', writeErr.message);
  } catch (error) {
    console.warn('⚠️ Detection cache write incomplete; returning detected hotspots', error);
  }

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

    const { data: { user }, error: userErr } = await withTimeout(
      'Authentication', 5000, (signal) => {
        const authClient = createClient(supabaseUrl, supabaseAnonKey, {
          global: {
            headers: { Authorization: authHeader },
            fetch: (url, options) => fetch(url, { ...options, signal }),
          },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        return authClient.auth.getUser();
      },
    );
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

    const body: unknown = await req.json();

    // Finder "Try on this look": the photo's pose as text for the try-on generator.
    if (body && typeof body === 'object' && (body as { mode?: unknown }).mode === 'pose') {
      const imageUrl = (body as { imageUrl?: unknown }).imageUrl;
      if (typeof imageUrl !== 'string' || !isAllowedImageUrl(imageUrl)) {
        return new Response(
          JSON.stringify({ success: false, error: 'A Finder photo URL is required' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 },
        );
      }
      const pose = await describePose(geminiApiKey, imageUrl, new AbortController().signal).catch((error) => {
        console.warn('⚠️ Pose description failed:', error);
        return null;
      });
      return new Response(JSON.stringify({ success: true, pose }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const urls = extractGarmentDetectionImageUrls(body);
    if (!urls.length) {
      return new Response(
        JSON.stringify({ success: false, error: 'imageUrl, imageUrls, or sources required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 },
      );
    }

    // Cap per-request batch so a runaway client can't fan out an unbounded
    // number of Gemini calls. Anything beyond is silently truncated; the
    // client should chunk if it needs more.
    const MAX_BATCH = 24;
    const work = urls.slice(0, MAX_BATCH);

    const results = await runDetectionBatch(
      work,
      (url, signal, deadlineAt) => detectForImage(url, geminiApiKey, adminClient, signal, deadlineAt),
      (imageUrl, error): DetectionRecord => {
        console.warn('⚠️ Detection incomplete:', imageUrl, error);
        return { imageUrl, hotspots: [], fromCache: false, detectorVersion: DETECTOR_VERSION,
          retryable: true, error: error instanceof Error ? error.message : 'Detection incomplete' };
      },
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
