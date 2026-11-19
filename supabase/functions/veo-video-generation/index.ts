/**
 * Try-on Video Generation Edge Function (Gemini Omni Flash)
 *
 * The function name and veo_* / google_veo metadata are kept because released
 * app versions poll on them; veo_operation_name now holds the Omni interaction id.
 *
 * Two-phase design to avoid client timeouts:
 *   action: 'start' — Starts a background interaction, saves its id to DB, returns immediately.
 *   action: 'check' — Polls the interaction once, and if done, stores the video.
 *
 * Requires GEMINI_API_KEY in Supabase Edge Function secrets.
 */
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendExpoPushToUser } from '../_shared/push.ts';
import { consumeVideoCredit, refundVideoCredit } from '../_shared/subscription.ts';
import {
  buildFashionVideoPrompt,
  SAFE_VIDEO_ANALYSIS,
  selectVideoPreset,
  VIDEO_DIRECTOR_VERSION,
} from './video-director.ts';
import { analyzeVideoSource } from './video-analysis-client.ts';
import {
  buildOmniHeaders,
  buildOmniInteractionPayload,
  decodeBase64Video,
  OMNI_INTERACTIONS_URL,
  parseOmniInteraction,
  resolveOmniRuntimeConfig,
  resolveVideoProviderCostBoundary,
} from './omni-request.ts';
import {
  buildVideoSourceMetadata,
  canonicalizeVideoSource,
  normalizeOptionalString,
} from './video-source.ts';
import {
  isValidVideoOperationName,
  isVideoJobInFlight,
  signOperationRecoveryToken,
  verifyOperationRecoveryToken,
} from './operation-recovery.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type SupabaseAdminClient = SupabaseClient<any, any, any>;

interface JsonError extends Error {
  status?: number;
  code?: string;
  details?: unknown;
}

const createJsonError = (
  message: string,
  status = 500,
  code = 'UNKNOWN_ERROR',
  details: unknown = null,
): JsonError => {
  const error = new Error(message) as JsonError;
  error.status = status;
  error.code = code;
  error.details = details;
  return error;
};

const jsonResponse = (payload: unknown, status = 200): Response =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

// ---------------------------------------------------------------------------
// Auth helper
// ---------------------------------------------------------------------------
const authenticateUser = async (req: Request) => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
    throw createJsonError('Authentication required', 401, 'UNAUTHENTICATED');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    throw createJsonError('Supabase environment is not configured', 500, 'SUPABASE_ENV_MISSING');
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData.user) {
    throw createJsonError('Authentication invalid or expired', 401, 'INVALID_AUTH');
  }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return { userId: authData.user.id, supabaseAdmin };
};

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------
const patchMetadata = async (
  supabaseAdmin: SupabaseAdminClient,
  tryOnResultId: string,
  userId: string,
  patch: Record<string, unknown>,
  extraColumns: Record<string, unknown> = {},
  throwOnError = false,
) => {
  const { data: existing, error: readError } = await supabaseAdmin
    .from('virtual_tryon_results')
    .select('processing_metadata')
    .eq('id', tryOnResultId)
    .eq('user_id', userId)
    .single();

  if (readError) {
    console.error('VIDEO_METADATA_READ_FAILED');
    if (throwOnError) {
      throw createJsonError('Failed to read video metadata', 500, 'VIDEO_METADATA_READ_FAILED');
    }
  }

  const current = ((existing?.processing_metadata as Record<string, unknown>) ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  const { error } = await supabaseAdmin
    .from('virtual_tryon_results')
    .update({
      processing_metadata: { ...current, ...patch, video_last_updated_at: now },
      updated_at: now,
      ...extraColumns,
    })
    .eq('id', tryOnResultId)
    .eq('user_id', userId);

  if (error) {
    console.error('VIDEO_METADATA_UPDATE_FAILED');
    if (throwOnError) {
      throw createJsonError('Failed to update video metadata', 500, 'VIDEO_METADATA_UPDATE_FAILED');
    }
  }
};

// ---------------------------------------------------------------------------
// Image fetch helper (chunked base64 to avoid stack overflow)
// ---------------------------------------------------------------------------
const imageUrlToBase64 = async (imageUrl: string): Promise<{ mimeType: string; data: string }> => {
  const imageResponse = await fetch(imageUrl);
  if (!imageResponse.ok) {
    throw createJsonError(`Failed to fetch source image (${imageResponse.status})`, 400, 'SOURCE_IMAGE_FETCH_FAILED');
  }
  const mimeType = imageResponse.headers.get('content-type') || 'image/png';
  const buffer = await imageResponse.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return { mimeType, data: btoa(binary) };
};

// ---------------------------------------------------------------------------
// ACTION: start — submit the video job and return immediately
// ---------------------------------------------------------------------------
const handleStart = async (
  supabaseAdmin: SupabaseAdminClient,
  userId: string,
  body: Record<string, any>,
) => {
  const config = resolveOmniRuntimeConfig({
    OMNI_VIDEO_MODEL: Deno.env.get('OMNI_VIDEO_MODEL'),
  });
  const tryOnResultId = normalizeOptionalString(body.tryOnResultId);
  const requestedImageUrl = normalizeOptionalString(body.imageUrl);
  const variationId = normalizeOptionalString(body.variationId);

  if (!tryOnResultId || !requestedImageUrl) {
    throw createJsonError('Missing required fields: tryOnResultId, imageUrl', 400, 'INVALID_REQUEST');
  }

  const { data: row, error: rowError } = await supabaseAdmin
    .from('virtual_tryon_results')
    .select('id, result_image_url, result_video_url, processing_metadata')
    .eq('id', tryOnResultId)
    .eq('user_id', userId)
    .single();
  if (rowError || !row) {
    throw createJsonError('Try-on result not found', 404, 'TRYON_RESULT_NOT_FOUND');
  }

  let variation = null;
  let canonicalBaseImageUrl: string | null = null;
  if (variationId) {
    const { data: variationRow, error: variationError } = await supabaseAdmin
      .from('virtual_tryon_variations')
      .select('id, user_id, tryon_result_id, variation_type, variation_value, image_url, metadata')
      .eq('id', variationId)
      .eq('tryon_result_id', tryOnResultId)
      .eq('user_id', userId)
      .single();
    if (variationError || !variationRow) {
      throw createJsonError('Selected variation was not found', 404, 'VARIATION_NOT_FOUND');
    }
    variation = variationRow;
  }

  const { data: baseVariationRow, error: baseVariationError } = await supabaseAdmin
    .from('virtual_tryon_variations')
    .select('id, image_url, created_at')
    .eq('tryon_result_id', tryOnResultId)
    .eq('user_id', userId)
    .eq('variation_type', 'base')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (baseVariationError) {
    throw createJsonError(
      'Failed to resolve the original try-on image',
      500,
      'BASE_VARIATION_LOOKUP_FAILED',
    );
  }
  if (baseVariationRow) {
    canonicalBaseImageUrl = normalizeOptionalString(baseVariationRow.image_url);
    if (!canonicalBaseImageUrl) {
      throw createJsonError(
        'Original try-on image is invalid',
        400,
        'BASE_VARIATION_SOURCE_INVALID',
      );
    }
  }
  // Legacy rows may predate base snapshots. Only in that case retain the
  // prior parent-row fallback; canonical base snapshots always take priority.

  const canonicalSource = canonicalizeVideoSource({
    requestedImageUrl,
    parentImageUrl: row.result_image_url,
    canonicalBaseImageUrl,
    variation,
  });
  if (!canonicalSource.ok) {
    throw createJsonError(canonicalSource.message, 400, canonicalSource.code);
  }
  const { imageUrl } = canonicalSource.source;
  const videoSourceMetadata = buildVideoSourceMetadata(canonicalSource.source);

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
  if (!geminiApiKey) {
    throw createJsonError('GEMINI_API_KEY is not configured', 500, 'GEMINI_ENV_MISSING');
  }
  const analysisModel = Deno.env.get('GEMINI_VIDEO_ANALYSIS_MODEL') || 'gemini-2.5-flash';

  // One video job per try-on at a time: the job id and status live on the
  // try-on row. A job older than the window is treated as abandoned.
  const existingMetadata = (row.processing_metadata ?? {}) as Record<string, unknown>;
  if (isVideoJobInFlight(existingMetadata, Date.now())) {
    throw createJsonError(
      'Another video for this look is still being made. Try again when it is ready.',
      409,
      'VIDEO_IN_PROGRESS',
    );
  }
  // Each variation keeps its own video; result_video_url is the shared
  // "latest video" slot. Clear it while the new job runs (clients wait for it
  // to fill) and put the previous video back if the job fails.
  const previousResultVideoUrl = normalizeOptionalString(row.result_video_url);
  const targetVariationId = variation?.id ?? normalizeOptionalString(baseVariationRow?.id);

  const allowUnlimited = (Deno.env.get('ALLOW_UNLIMITED_TRYONS') || '').toLowerCase() === 'true';
  let videoReservation = null;
  if (!allowUnlimited) {
    try {
      videoReservation = await consumeVideoCredit(supabaseAdmin, userId);
    } catch (creditError) {
      const msg = creditError instanceof Error ? creditError.message : 'VIDEO_CREDIT_ERROR';
      const status = (msg === 'VIDEO_LIMIT_EXCEEDED' || msg === 'NO_USAGE_BALANCE') ? 402 : 500;
      // `hasAllotment` is true when the user's tier grants video credits but the
      // monthly allotment is spent (e.g. a Pro user past their 2/month). In that
      // case telling them to "Upgrade to Pro" is wrong — they already are Pro.
      const hasAllotment =
        (creditError as { hasAllotment?: boolean })?.hasAllotment === true;
      let userMsg: string;
      let code = msg;
      if (status !== 402) {
        userMsg = 'Unable to reserve a video credit. Please try again later.';
      } else if (hasAllotment) {
        userMsg =
          "You've used all your AI videos this month. They reset on your renewal date, or grab a Video Pack to keep going.";
        code = 'VIDEO_CREDITS_DEPLETED';
      } else {
        userMsg = 'AI videos are a Pro feature. Upgrade or grab a Video Pack to continue.';
      }
      throw createJsonError(userMsg, status, code);
    }
  }

  let operationName: string;
  let providerAccepted = false;
  try {
    const requestedAt = new Date().toISOString();
    await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
      video_generation_status: 'processing',
      video_requested_at: requestedAt,
      video_generation_error: null,
      veo_operation_name: null,
      video_completed_at: null,
      video_generation_last_completed_at: null,
      video_generation_last_failed_at: null,
      video_provider: 'google_veo',
      video_model_used: config.model,
      video_resolution: config.resolution,
      video_aspect_ratio: config.aspectRatio,
      video_duration_seconds: config.durationSeconds,
      ...videoSourceMetadata,
      video_last_requested_at: requestedAt,
      video_prompt_used: null,
      video_scene_description: null,
      video_target_gender: null,
      video_generation_prompt: null,
      video_previous_result_url: previousResultVideoUrl,
      video_target_variation_id: targetVariationId,
    }, { processing_status: 'processing', error_message: null, result_video_url: null }, true);

    const imageData = await imageUrlToBase64(imageUrl);

    let analysis = SAFE_VIDEO_ANALYSIS;
    let analysisFallbackReason: string | null = null;
    const analysisStartedAt = Date.now();
    try {
      analysis = await analyzeVideoSource({
        apiKey: geminiApiKey,
        model: analysisModel,
        image: imageData,
      });
    } catch (error) {
      analysisFallbackReason = error instanceof Error ? error.message : 'analysis_failed';
    }
    const analysisDurationMs = Date.now() - analysisStartedAt;
    // Regenerating rotates to a different safe style than the last video.
    const previousPresetId = (row.processing_metadata as Record<string, unknown> | null)?.video_preset_id;
    const preset = selectVideoPreset(analysis, `${tryOnResultId}:${imageUrl}:${requestedAt}`, previousPresetId);
    const prompt = buildFashionVideoPrompt(preset.id, analysis.outfit);
    const omniPayload = buildOmniInteractionPayload({ prompt, image: imageData, config });

    await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
      video_analysis_model: analysisModel,
      video_source_analysis: analysis,
      video_analysis_fallback_reason: analysisFallbackReason,
      video_director_version: VIDEO_DIRECTOR_VERSION,
      video_preset_id: preset.id,
      video_generation_prompt: prompt,
      video_analysis_duration_ms: analysisDurationMs,
    }, {}, true);

    const startResp = await fetch(OMNI_INTERACTIONS_URL, {
      method: 'POST',
      headers: buildOmniHeaders(geminiApiKey),
      body: JSON.stringify(omniPayload),
    });
    // HTTP success is the conservative provider-cost boundary. Once crossed,
    // malformed JSON or a missing interaction id may still represent a
    // billable/running job, so the reservation must not be refunded.
    providerAccepted = resolveVideoProviderCostBoundary(startResp.ok).providerAccepted;

    if (!startResp.ok) {
      const errBody = await startResp.text();
      let msg = errBody;
      try {
        const parsed = JSON.parse(errBody);
        msg = parsed?.error?.message || errBody;
      } catch { /* use raw */ }

      await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
        video_generation_status: 'failed',
        video_generation_error: msg,
      }, { processing_status: 'failed', error_message: msg, result_video_url: previousResultVideoUrl }, true);

      throw createJsonError(
        `Video API error: ${msg}`,
        502,
        'VEO_START_FAILED',
        errBody,
      );
    }

    const startData = await startResp.json();
    operationName = String(startData?.id || '').trim();
    if (!isValidVideoOperationName(operationName)) {
      throw createJsonError('Video provider did not return a valid interaction id', 502, 'VEO_OPERATION_NAME_INVALID');
    }
  } catch (error) {
    const failureMessage = error instanceof Error && error.message.trim()
      ? error.message
      : 'Video generation could not be started';

    try {
      await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
        video_generation_status: 'failed',
        video_generation_error: failureMessage,
      }, { processing_status: 'failed', error_message: failureMessage, result_video_url: previousResultVideoUrl });
    } catch {
      console.error('Failed to finalize pre-acceptance video metadata');
    }

    if (
      videoReservation
      && resolveVideoProviderCostBoundary(providerAccepted).shouldRefundReservation
    ) {
      try {
        await refundVideoCredit(supabaseAdmin, videoReservation);
      } catch {
        console.error('Video credit refund failed');
      }
    }
    throw error;
  }

  // A valid operation name lets the client recover and poll the accepted job.
  // The non-refundable cost boundary was already crossed at provider HTTP 2xx.
  try {
    await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
      veo_operation_name: operationName,
      video_generation_status: 'processing',
    }, {}, true);
  } catch {
    console.error('VEO_OPERATION_PERSIST_FAILED');
    const recoverySecret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const recoveryToken = await signOperationRecoveryToken(recoverySecret, {
      userId,
      tryOnResultId,
      operationName,
    });
    return jsonResponse({
      success: true,
      message: 'Video generation started; operation recovery required',
      data: {
        tryOnResultId,
        operationName,
        status: 'processing',
        operationPersisted: false,
        recoveryToken,
      },
    });
  }

  return jsonResponse({
    success: true,
    message: 'Video generation started',
    data: { tryOnResultId, operationName, status: 'processing', operationPersisted: true },
  });
};

// ---------------------------------------------------------------------------
// ACTION: check — poll the video job once; if done, store the video
// ---------------------------------------------------------------------------
const handleCheck = async (
  supabaseAdmin: SupabaseAdminClient,
  userId: string,
  body: Record<string, any>,
) => {
  const tryOnResultId = body.tryOnResultId?.trim();
  if (!tryOnResultId) {
    throw createJsonError('tryOnResultId is required', 400, 'INVALID_REQUEST');
  }

  const { data: row, error: rowError } = await supabaseAdmin
    .from('virtual_tryon_results')
    .select('processing_metadata, result_video_url')
    .eq('id', tryOnResultId)
    .eq('user_id', userId)
    .single();

  if (rowError || !row) {
    throw createJsonError('Try-on result not found', 404, 'TRYON_RESULT_NOT_FOUND');
  }

  // Already completed
  if (row.result_video_url) {
    return jsonResponse({
      success: true,
      data: { tryOnResultId, status: 'completed', videoUrl: row.result_video_url },
    });
  }

  const metadata = (row.processing_metadata ?? {}) as Record<string, any>;
  const persistedOperationName = normalizeOptionalString(metadata?.veo_operation_name);
  let operationName = persistedOperationName;
  if (!operationName) {
    const recoveryOperationName = body.operationName;
    const recoveryToken = body.recoveryToken;
    if (!isValidVideoOperationName(recoveryOperationName)) {
      throw createJsonError('A valid recovery operation is required', 400, 'INVALID_RECOVERY_OPERATION');
    }
    if (typeof recoveryToken !== 'string' || !recoveryToken) {
      throw createJsonError('A recovery token is required', 400, 'RECOVERY_TOKEN_REQUIRED');
    }
    const recoverySecret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const isValidRecovery = await verifyOperationRecoveryToken(recoverySecret, {
      userId,
      tryOnResultId,
      operationName: recoveryOperationName,
    }, recoveryToken);
    if (!isValidRecovery) {
      throw createJsonError('Operation recovery authorization failed', 403, 'INVALID_RECOVERY_TOKEN');
    }
    await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
      veo_operation_name: recoveryOperationName,
      video_generation_status: 'processing',
    }, {}, true);
    operationName = recoveryOperationName;
  }

  // Already failed
  if (metadata.video_generation_status === 'failed') {
    return jsonResponse({
      success: false,
      error: metadata.video_generation_error || 'Video generation failed',
      data: { tryOnResultId, status: 'failed' },
    });
  }

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
  if (!geminiApiKey) {
    throw createJsonError('GEMINI_API_KEY not configured', 500, 'GEMINI_ENV_MISSING');
  }

  // Poll the interaction once
  const opResp = await fetch(`${OMNI_INTERACTIONS_URL}/${operationName}`, {
    headers: buildOmniHeaders(geminiApiKey),
  });

  if (!opResp.ok) {
    const errBody = await opResp.text();
    throw createJsonError('Failed to check video generation', 502, 'VEO_POLL_FAILED', errBody);
  }

  const interaction = parseOmniInteraction(await opResp.json());

  if (interaction.state === 'processing') {
    return jsonResponse({
      success: true,
      data: { tryOnResultId, status: 'processing' },
    });
  }

  if (interaction.state === 'failed') {
    await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
      video_generation_status: 'failed',
      video_generation_error: interaction.message,
      veo_error_code: interaction.code,
    }, {
      processing_status: 'failed',
      error_message: interaction.message,
      result_video_url: normalizeOptionalString(metadata.video_previous_result_url),
    });

    return jsonResponse({
      success: false,
      error: interaction.message,
      data: { tryOnResultId, status: 'failed' },
    });
  }

  let videoBytes: ArrayBuffer | Uint8Array;
  let contentType = interaction.video.mimeType;
  if (interaction.video.data) {
    videoBytes = decodeBase64Video(interaction.video.data);
  } else {
    const videoResp = await fetch(interaction.video.uri as string, {
      headers: { 'x-goog-api-key': geminiApiKey },
      redirect: 'follow',
    });
    if (!videoResp.ok) {
      throw createJsonError('Failed to download generated video', 502, 'VEO_DOWNLOAD_FAILED');
    }
    contentType = videoResp.headers.get('content-type') || contentType;
    videoBytes = await videoResp.arrayBuffer();
  }
  const filePath = `${userId}/videos/veo-${tryOnResultId}-${Date.now()}.mp4`;

  const { error: uploadError } = await supabaseAdmin.storage
    .from('tryon-results')
    .upload(filePath, videoBytes, { contentType, upsert: false });

  if (uploadError) {
    throw createJsonError('Failed to upload video to storage', 500, 'VIDEO_UPLOAD_FAILED', uploadError.message);
  }

  const { data: { publicUrl } } = supabaseAdmin.storage.from('tryon-results').getPublicUrl(filePath);

  // Update DB with final video URL
  await patchMetadata(supabaseAdmin, tryOnResultId, userId, {
    video_generation_status: 'completed',
    video_generation_error: null,
    video_completed_at: new Date().toISOString(),
    veo_source_video_uri: interaction.video.uri,
    result_video_storage_path: filePath,
    video_previous_result_url: null,
  }, {
    processing_status: 'completed',
    result_video_url: publicUrl,
    error_message: null,
  }, true);

  // The video also belongs to the variation it was made from, so other
  // variations of this look can get their own videos.
  const targetVariationId = normalizeOptionalString(metadata.video_target_variation_id)
    ?? normalizeOptionalString(metadata.video_variation_id);
  if (targetVariationId) {
    const { error: variationVideoError } = await supabaseAdmin
      .from('virtual_tryon_variations')
      .update({
        video_url: publicUrl,
        video_storage_path: filePath,
        video_preset_id: normalizeOptionalString(metadata.video_preset_id),
        video_completed_at: new Date().toISOString(),
      })
      .eq('id', targetVariationId)
      .eq('tryon_result_id', tryOnResultId)
      .eq('user_id', userId);
    if (variationVideoError) console.error('VARIATION_VIDEO_PERSIST_FAILED');
  }

  await sendExpoPushToUser(supabaseAdmin, userId, {
    title: 'Your style video is ready',
    body: 'Tap to view your generated try-on video.',
    preferenceKey: 'videoCompleted',
    data: {
      source: 'video_generation',
      tryOnResultId,
      url: `colorsoflife://tryon-result/${tryOnResultId}`,
    },
  });

  return jsonResponse({
    success: true,
    message: 'Video generated successfully',
    data: { tryOnResultId, status: 'completed', videoUrl: publicUrl },
  });
};

// ---------------------------------------------------------------------------
// Main handler
// ---------------------------------------------------------------------------
serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { userId, supabaseAdmin } = await authenticateUser(req);
    const body = await req.json();
    const action = (body.action || 'start').toLowerCase();

    if (action === 'start') {
      return await handleStart(supabaseAdmin, userId, body);
    }
    if (action === 'check') {
      return await handleCheck(supabaseAdmin, userId, body);
    }

    throw createJsonError(`Unknown action: ${action}`, 400, 'INVALID_ACTION');
  } catch (rawError) {
    const error = rawError as JsonError;
    console.error('veo-video-generation error:', error.code ?? 'UNKNOWN_ERROR');
    return jsonResponse(
      { success: false, error: error.message, code: error.code ?? 'UNKNOWN_ERROR', details: error.details ?? null },
      error.status ?? 500,
    );
  }
});
