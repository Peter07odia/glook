import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  buildWidgetTryOnRequest,
  classifyTryOnStartFailure,
  hasValidInternalSecret,
  isEligibleWidgetAvatar,
  isReadyNotificationDue,
  validateWidgetOutfitItems,
} from './schedulerModel.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-widget-internal-secret',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  try {
    const internalSecret = requiredEnv('WIDGET_TRYON_INTERNAL_SECRET');
    const candidateSecret = req.headers.get('x-widget-internal-secret') || parseBearer(req.headers.get('Authorization'));
    if (!hasValidInternalSecret(candidateSecret, internalSecret)) {
      return json({ success: false, error: 'Invalid scheduler secret' }, 401);
    }

    const supabaseUrl = requiredEnv('SUPABASE_URL');
    const supabaseServiceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json().catch(() => ({}));
    const batchSize = Math.max(1, Math.min(Number(body.batchSize || Deno.env.get('WIDGET_TRYON_BATCH_SIZE') || 5), 20));
    const nowIso = new Date().toISOString();
    const notifications = await sendDueReadyNotifications(serviceClient, nowIso, batchSize);

    const { data: dueJobs, error: dueError } = await serviceClient
      .from('widget_tryon_jobs')
      .select('id,user_id,planned_outfit_id,outfit_version,status,due_at,retry_count')
      .eq('status', 'scheduled')
      .lte('due_at', nowIso)
      .order('due_at', { ascending: true })
      .limit(batchSize);

    if (dueError) {
      throw new Error(`Failed to load due widget jobs: ${dueError.message}`);
    }

    const results = [];
    for (const job of dueJobs || []) {
      results.push(await processJob({
        serviceClient,
        supabaseUrl,
        internalSecret,
        job,
      }));
    }

    return json({
      success: true,
      data: {
        claimed: results.filter((result) => result.claimed).length,
        processed: results,
        notifications,
      },
    });
  } catch (error) {
    console.error('widget-tryon-scheduler failed:', error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }, 500);
  }
});

async function processJob({ serviceClient, supabaseUrl, internalSecret, job }: {
  serviceClient: any;
  supabaseUrl: string;
  internalSecret: string;
  job: any;
}) {
  const nowIso = new Date().toISOString();
  const { data: claimed, error: claimError } = await serviceClient
    .from('widget_tryon_jobs')
    .update({ status: 'processing', locked_at: nowIso, updated_at: nowIso })
    .eq('id', job.id)
    .eq('status', 'scheduled')
    .select('id,user_id,planned_outfit_id,outfit_version,retry_count')
    .single();

  if (claimError || !claimed) {
    return {
      jobId: job.id,
      claimed: false,
      status: 'skipped',
      error: claimError?.message || 'already claimed',
    };
  }

  const { data: planned, error: plannedError } = await serviceClient
    .from('planned_outfits')
    .select('id,user_id,date,outfit_snapshot,outfit_version,widget_tryon_enabled')
    .eq('id', claimed.planned_outfit_id)
    .eq('user_id', claimed.user_id)
    .maybeSingle();

  if (plannedError || !planned || !planned.widget_tryon_enabled || planned.outfit_version !== claimed.outfit_version) {
    const errorCode = !planned ? 'PLANNED_OUTFIT_NOT_FOUND' : !planned.widget_tryon_enabled ? 'WIDGET_TRYON_DISABLED' : 'STALE_OUTFIT_VERSION';
    await markJob(serviceClient, claimed.id, 'needs_action', {
      errorCode,
      errorMessage: plannedError?.message || errorCode,
    });
    return { jobId: claimed.id, claimed: true, status: 'needs_action', errorCode };
  }

  const { data: avatar, error: avatarError } = await serviceClient
    .from('user_avatars')
    .select('id,avatar_url,avatar_type,is_primary,processing_status,is_default_model')
    .eq('user_id', claimed.user_id)
    .in('avatar_type', ['custom', 'ai_generated'])
    .eq('is_primary', true)
    .eq('processing_status', 'completed')
    .eq('is_default_model', false)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (avatarError || !isEligibleWidgetAvatar(avatar)) {
    const errorCode = 'MISSING_PRIMARY_CUSTOM_AVATAR';
    await markJob(serviceClient, claimed.id, 'needs_action', {
      errorCode,
      errorMessage: 'Create a primary custom avatar to use daily widget try-on.',
    });
    await sendActionRequiredPush(serviceClient, claimed.user_id, errorCode);
    return { jobId: claimed.id, claimed: true, status: 'needs_action', errorCode };
  }

  const itemValidation = validateWidgetOutfitItems(planned.outfit_snapshot);
  if (!itemValidation.valid) {
    const errorCode = itemValidation.errorCode || 'INVALID_OUTFIT_SNAPSHOT';
    await markJob(serviceClient, claimed.id, 'needs_action', {
      errorCode,
      errorMessage: itemValidation.errorMessage || errorCode,
    });
    await sendActionRequiredPush(serviceClient, claimed.user_id, errorCode);
    return { jobId: claimed.id, claimed: true, status: 'needs_action', errorCode };
  }

  const tryOnRequest = buildWidgetTryOnRequest({
    userId: claimed.user_id,
    jobId: claimed.id,
    plannedOutfitId: planned.id,
    outfitVersion: planned.outfit_version,
    date: planned.date,
    avatar,
    outfitSnapshot: planned.outfit_snapshot,
  });

  const response = await fetch(`${supabaseUrl}/functions/v1/gemini-virtual-tryon`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-widget-internal-secret': internalSecret,
    },
    body: JSON.stringify(tryOnRequest),
  });
  const responseBody = await response.json().catch(() => ({}));

  if (!response.ok || responseBody?.success === false) {
    const classification = classifyTryOnStartFailure({
      status: response.status,
      code: responseBody?.code || responseBody?.errorCode,
      error: responseBody?.error || responseBody?.message,
    }, Number(claimed.retry_count || 0));

    await markJob(serviceClient, claimed.id, classification.status, {
      errorCode: classification.errorCode,
      errorMessage: responseBody?.error || responseBody?.message || classification.errorCode,
      retry: classification.retry,
      retryCount: Number(claimed.retry_count || 0),
    });

    if (classification.status === 'needs_action') {
      await sendActionRequiredPush(serviceClient, claimed.user_id, classification.errorCode);
    }

    return {
      jobId: claimed.id,
      claimed: true,
      status: classification.status,
      errorCode: classification.errorCode,
      retry: classification.retry,
    };
  }

  const tryonResultId = responseBody?.data?.tryonResultId || null;
  await serviceClient
    .from('widget_tryon_jobs')
    .update({
      status: 'processing',
      tryon_result_id: tryonResultId,
      error_code: null,
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', claimed.id);

  return {
    jobId: claimed.id,
    claimed: true,
    status: 'processing',
    tryonResultId,
  };
}

async function markJob(serviceClient: any, jobId: string, status: string, options: {
  errorCode: string;
  errorMessage: string;
  retry?: boolean;
  retryCount?: number;
}) {
  const patch: Record<string, unknown> = {
    status,
    error_code: options.errorCode,
    error_message: options.errorMessage,
    updated_at: new Date().toISOString(),
  };

  if (status === 'failed' || status === 'needs_action') {
    patch.completed_at = new Date().toISOString();
  }

  if (options.retry) {
    patch.due_at = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    patch.retry_count = Number(options.retryCount || 0) + 1;
    patch.locked_at = null;
  }

  await serviceClient
    .from('widget_tryon_jobs')
    .update(patch)
    .eq('id', jobId);
}

async function sendActionRequiredPush(serviceClient: any, userId: string, errorCode: string) {
  const body = errorCode === 'TRYON_LIMIT_EXCEEDED' || errorCode === 'NO_USAGE_BALANCE'
    ? 'Your planned look needs a try-on credit before it can be generated.'
    : errorCode === 'MISSING_PRIMARY_CUSTOM_AVATAR'
      ? "Add a primary custom avatar to generate today's widget try-on."
      : "One item in today's planned look needs an image before try-on.";

  await sendExpoPushToUser(serviceClient, userId, {
    title: 'Daily try-on needs attention',
    body,
    data: { source: 'daily_widget', errorCode },
  });
}

async function sendDueReadyNotifications(serviceClient: any, nowIso: string, batchSize: number) {
  const { data: candidates, error } = await serviceClient
    .from('widget_tryon_jobs')
    .select('id,user_id,planned_outfit_id,status,tryon_result_id,notification_due_at,notification_sent_at')
    .eq('status', 'ready')
    .is('notification_sent_at', null)
    .lte('notification_due_at', nowIso)
    .order('notification_due_at', { ascending: true })
    .limit(batchSize);

  if (error) {
    throw new Error(`Failed to load due widget notifications: ${error.message}`);
  }

  const results = [];
  for (const candidate of candidates || []) {
    if (!isReadyNotificationDue({
      status: candidate.status,
      notificationDueAt: candidate.notification_due_at,
      notificationSentAt: candidate.notification_sent_at,
    }, new Date(nowIso))) continue;

    const { data: claimed } = await serviceClient
      .from('widget_tryon_jobs')
      .update({ notification_sent_at: nowIso, updated_at: nowIso })
      .eq('id', candidate.id)
      .eq('status', 'ready')
      .is('notification_sent_at', null)
      .select('id')
      .maybeSingle();
    if (!claimed) continue;

    const { data: planned } = await serviceClient
      .from('planned_outfits')
      .select('date')
      .eq('id', candidate.planned_outfit_id)
      .maybeSingle();
    const date = planned?.date || null;
    const tryonResultId = candidate.tryon_result_id || null;
    const delivered = await sendExpoPushToUser(serviceClient, candidate.user_id, {
      title: "Today's look is ready",
      body: 'Your daily try-on is ready to view.',
      data: {
        source: 'daily_widget',
        tryonResultId,
        date,
        url: tryonResultId
          ? `colorsoflife://tryon-result/${tryonResultId}${date ? `?date=${date}` : ''}`
          : 'colorsoflife://try-on',
      },
    });

    if (!delivered) {
      await serviceClient
        .from('widget_tryon_jobs')
        .update({ notification_sent_at: null, updated_at: new Date().toISOString() })
        .eq('id', candidate.id);
    }
    results.push({ jobId: candidate.id, delivered });
  }

  return results;
}

async function sendExpoPushToUser(serviceClient: any, userId: string, message: {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}) {
  const { data: tokens } = await serviceClient
    .from('user_push_tokens')
    .select('expo_push_token')
    .eq('user_id', userId)
    .eq('enabled', true);

  const pushTokens = (tokens || [])
    .map((row: { expo_push_token?: string }) => row.expo_push_token)
    .filter(Boolean);

  if (pushTokens.length === 0) return true;

  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(pushTokens.map((to: string) => ({
        to,
        title: message.title,
        body: message.body,
        data: message.data || {},
      }))),
    });
    if (!response.ok) throw new Error(`Expo push returned HTTP ${response.status}`);
    return true;
  } catch (error) {
    console.error('Failed to send Expo push:', error);
    return false;
  }
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function parseBearer(authHeader: string | null): string | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  return authHeader.slice('Bearer '.length).trim();
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}
