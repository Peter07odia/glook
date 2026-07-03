import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-widget-token',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = requiredEnv('SUPABASE_URL');
    const supabaseServiceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    const url = new URL(req.url);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const token =
      req.headers.get('x-widget-token') ||
      url.searchParams.get('token') ||
      body.token;
    const date =
      url.searchParams.get('date') ||
      body.date ||
      new Date().toISOString().slice(0, 10);

    if (!token || typeof token !== 'string') {
      return json({ success: false, error: 'Widget token is required' }, 401);
    }

    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const tokenHash = await sha256Hex(token);
    const { data: device, error: deviceError } = await serviceClient
      .from('widget_devices')
      .select('id,user_id')
      .eq('token_hash', tokenHash)
      .is('revoked_at', null)
      .single();

    if (deviceError || !device) {
      return json({ success: false, error: 'Widget token is invalid' }, 401);
    }

    await serviceClient
      .from('widget_devices')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', device.id);

    const { data: planned, error: plannedError } = await serviceClient
      .from('planned_outfits')
      .select('id,user_id,date,timezone,outfit_snapshot,outfit_version,widget_tryon_enabled,scheduled_generation_at,reveal_at,notification_at,approved_at,updated_at')
      .eq('user_id', device.user_id)
      .eq('date', date)
      .maybeSingle();

    if (plannedError) {
      throw new Error(`Failed to load planned outfit: ${plannedError.message}`);
    }

    if (!planned) {
      return json({
        success: true,
        data: {
          status: 'no_plan',
          date,
          outfit: null,
          job: null,
          resultImageUrl: null,
          tryonResultId: null,
        },
      });
    }

    const { data: job, error: jobError } = await serviceClient
      .from('widget_tryon_jobs')
      .select('id,status,due_at,reveal_at,notification_due_at,notification_sent_at,tryon_result_id,retry_count,error_code,error_message,updated_at,completed_at')
      .eq('planned_outfit_id', planned.id)
      .eq('outfit_version', planned.outfit_version)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (jobError) {
      throw new Error(`Failed to load widget job: ${jobError.message}`);
    }

    let resultImageUrl: string | null = null;
    let resultStatus: string | null = null;
    if (job?.tryon_result_id) {
      const { data: result } = await serviceClient
        .from('virtual_tryon_results')
        .select('result_image_url,processing_status')
        .eq('id', job.tryon_result_id)
        .eq('user_id', device.user_id)
        .maybeSingle();
      resultImageUrl = widgetImageUrl(result?.result_image_url || null, 640, 960);
      resultStatus = result?.processing_status || null;
    }

    // Widget extensions have a ~30MB memory cap on physical devices; a
    // full-size try-on PNG (5-7MB, 2-3K pixels) kills the widget process
    // during decode. Serve storage images through the resize endpoint so the
    // widget only ever downloads widget-sized derivatives.
    const outfitSnapshot = planned.outfit_snapshot && Array.isArray(planned.outfit_snapshot.items)
      ? {
          ...planned.outfit_snapshot,
          items: planned.outfit_snapshot.items.map((item: Record<string, unknown>) => ({
            ...item,
            image: widgetImageUrl(item.image as string | null, 256, 256),
            imageUrl: widgetImageUrl(item.imageUrl as string | null, 256, 256),
          })),
        }
      : planned.outfit_snapshot;

    const status = resultImageUrl && resultStatus === 'completed'
      ? 'ready'
      : (job?.status || (planned.widget_tryon_enabled ? 'scheduled' : 'needs_action'));

    return json({
      success: true,
      data: {
        status,
        date: planned.date,
        timezone: planned.timezone,
        outfit: outfitSnapshot,
        outfitVersion: planned.outfit_version,
        scheduledGenerationAt: planned.scheduled_generation_at,
        revealAt: planned.reveal_at,
        notificationAt: planned.notification_at,
        widgetTryOnEnabled: planned.widget_tryon_enabled,
        job,
        resultImageUrl,
        tryonResultId: job?.tryon_result_id || null,
      },
    });
  } catch (error) {
    console.error('widget-daily-look failed:', error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }, 500);
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

const STORAGE_PUBLIC_PREFIX = '/storage/v1/object/public/';

/** Rewrite our public storage URLs through the image resize endpoint;
 *  external (web search) image URLs pass through unchanged. resize=contain
 *  is required: a single dimension keeps the other at ORIGINAL size and
 *  center-crops, which visibly chopped the sides off try-on heroes. */
function widgetImageUrl(url: string | null | undefined, width: number, height: number): string | null {
  if (!url || typeof url !== 'string') return url ?? null;
  if (!url.includes(STORAGE_PUBLIC_PREFIX)) return url;
  const transformed = url.replace(STORAGE_PUBLIC_PREFIX, '/storage/v1/render/image/public/');
  const separator = transformed.includes('?') ? '&' : '?';
  return `${transformed}${separator}width=${width}&height=${height}&resize=contain&quality=80`;
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
