/**
 * Gemini Virtual Try-On Edge Function
 *
 * Handles:
 * - Avatar/Model creation from user photos
 * - Virtual try-on with clothing items
 * - Dynamic variations (pose, scene, angle)
 * - Color customization
 *
 * Powered by OpenAI for avatar creation and Google Gemini for try-on workflows
 */
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  TRYON_SCENE_CATALOG,
  getTryOnScene,
} from '../../../shared/tryOnSceneCatalog.ts';
import { sendExpoPushToUser } from '../_shared/push.ts';
import {
  consumeTryOnCredit,
  refundTryOnCredit,
  consumeVariationCredit,
  refundVariationCredit,
} from '../_shared/subscription.ts';
import {
  buildQueuedTryOnMetadata,
  buildTryOnPrompt,
  buildTryOnVariationPrompt,
  shouldUseMainVariationRoute,
  checkFetchedImageResponse,
  extractFinalImageFromResponse,
  planTryOnPasses,
  selectTryOnModelRouting,
  sortGarmentsForLayering,
  validateFrameLock,
  MAX_DETAIL_VIEWS_PER_GARMENT,
  MAX_DETAIL_VIEWS_PER_PASS,
} from './tryon-helpers.ts';
import {
  AVATAR_PROMPT_VERSION,
  buildAvatarSourceAnalysisPrompt,
  buildBodyOnlyAvatarPrompt,
  normalizeAvatarSourceAnalysis,
  resolveAvatarPromptGender,
  shouldPreferRetryIdentityAttempt,
} from './avatar-analysis.ts';
import {
  fetchOpenAICompatibleImageDataUrl,
  generateOpenAIAvatar,
} from './openai-avatar.ts';
import { resolveVariationSourceUrl } from './variation-base.ts';
import {
  findPersistedVariation,
  normalizePersistRequest,
  persistVariation,
  userOwnsTryOnResult,
  variationTypeFromRequest,
} from './variation-persist.ts';
// =====================================
// Helper Functions
// =====================================
/**
 * Fetch image from URL and convert to base64
 * FIXED: Process in chunks to avoid stack overflow for large images
 *
 * Validates that the URL actually returns an image. Without these guards a
 * stale/expired/404 storage URL returns a JSON or HTML error body that would
 * otherwise be base64-encoded and sent to Gemini as "image" bytes, producing
 * the opaque "Unable to process input image" failure. Throw SOURCE_IMAGE_*
 * codes instead so callers can surface an accurate, actionable message.
 */ async function urlToBase64(url) {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    console.error('URL to base64 fetch failed:', error);
    throw new Error(`SOURCE_IMAGE_FETCH_FAILED: ${error.message}`);
  }

  const headerCheck = checkFetchedImageResponse({
    status: response.status,
    ok: response.ok,
    contentType: response.headers.get('content-type'),
  });
  if (headerCheck) {
    let detail = '';
    try {
      detail = (await response.text()).slice(0, 200);
    } catch (_) {}
    console.error(`URL to base64 rejected ${url}: ${headerCheck}${detail ? ` | body: ${detail}` : ''}`);
    throw new Error(headerCheck);
  }

  try {
    const arrayBuffer = await response.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const sizeCheck = checkFetchedImageResponse({
      status: response.status,
      ok: response.ok,
      contentType: response.headers.get('content-type'),
      byteLength: bytes.length,
    });
    if (sizeCheck) {
      throw new Error(sizeCheck);
    }
    // Process in chunks to avoid "Maximum call stack size exceeded" error
    let binary = '';
    const chunkSize = 0x8000; // 32KB chunks
    for(let i = 0; i < bytes.length; i += chunkSize){
      const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      binary += String.fromCharCode(...chunk);
    }
    const base64 = btoa(binary);
    return base64;
  } catch (error) {
    console.error('URL to base64 conversion failed:', error);
    if (error?.message?.startsWith('SOURCE_IMAGE_')) throw error;
    throw new Error(`Failed to convert URL to base64: ${error.message}`);
  }
}
/**
 * Parse data URL to extract MIME type and base64 data
 */ function parseDataUrl(dataUrl) {
  const arr = dataUrl.split(',');
  if (arr.length < 2) {
    throw new Error("Invalid data URL");
  }
  const mimeMatch = arr[0].match(/:(.*?);/);
  if (!mimeMatch || !mimeMatch[1]) {
    throw new Error("Could not parse MIME type from data URL");
  }
  return {
    mimeType: mimeMatch[1],
    data: arr[1]
  };
}
/**
 * Create Gemini-compatible image part
 */ function createImagePart(base64Data, mimeType = 'image/jpeg') {
  if (base64Data.startsWith('data:')) {
    const parsed = parseDataUrl(base64Data);
    return {
      inlineData: {
        mimeType: parsed.mimeType,
        data: parsed.data
      }
    };
  }
  return {
    inlineData: {
      mimeType,
      data: base64Data
    }
  };
}
function ensureImageDataUrl(base64OrDataUrl, mimeType = 'image/jpeg') {
  return base64OrDataUrl.startsWith('data:')
    ? base64OrDataUrl
    : `data:${mimeType};base64,${base64OrDataUrl}`;
}
function base64ToBytes(base64Data) {
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for(let i = 0; i < binary.length; i++){
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
function readUint16BE(bytes, offset) {
  return bytes[offset] << 8 | bytes[offset + 1];
}
function readUint32BE(bytes, offset) {
  return (bytes[offset] << 24 >>> 0) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3];
}
function parsePngDimensions(bytes) {
  if (bytes.length < 24) return null;
  const pngSignature = [
    0x89,
    0x50,
    0x4E,
    0x47,
    0x0D,
    0x0A,
    0x1A,
    0x0A
  ];
  for(let i = 0; i < pngSignature.length; i++){
    if (bytes[i] !== pngSignature[i]) return null;
  }
  return {
    width: readUint32BE(bytes, 16),
    height: readUint32BE(bytes, 20)
  };
}
function parseJpegDimensions(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
  let offset = 2;
  while(offset + 9 < bytes.length){
    if (bytes[offset] !== 0xFF) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1];
    offset += 2;
    if (marker === 0xD9 || marker === 0xDA) break;
    if (offset + 2 > bytes.length) break;
    const segmentLength = readUint16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
    const isStartOfFrame = marker >= 0xC0 && marker <= 0xC3 || marker >= 0xC5 && marker <= 0xC7 || marker >= 0xC9 && marker <= 0xCB || marker >= 0xCD && marker <= 0xCF;
    if (isStartOfFrame && offset + 7 < bytes.length) {
      const height = readUint16BE(bytes, offset + 3);
      const width = readUint16BE(bytes, offset + 5);
      if (width > 0 && height > 0) {
        return {
          width,
          height
        };
      }
    }
    offset += segmentLength;
  }
  return null;
}
function parseWebpDimensions(bytes) {
  if (bytes.length < 30) return null;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || webp !== 'WEBP') return null;
  const chunkType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunkType === 'VP8X' && bytes.length >= 30) {
    const width = 1 + (bytes[24] | bytes[25] << 8 | bytes[26] << 16);
    const height = 1 + (bytes[27] | bytes[28] << 8 | bytes[29] << 16);
    return {
      width,
      height
    };
  }
  if (chunkType === 'VP8 ' && bytes.length >= 30) {
    const width = (bytes[26] | bytes[27] << 8) & 0x3FFF;
    const height = (bytes[28] | bytes[29] << 8) & 0x3FFF;
    if (width > 0 && height > 0) {
      return {
        width,
        height
      };
    }
  }
  if (chunkType === 'VP8L' && bytes.length >= 25) {
    const width = 1 + ((bytes[22] & 0x3F) << 8 | bytes[21]);
    const height = 1 + ((bytes[24] & 0x0F) << 10 | bytes[23] << 2 | (bytes[22] & 0xC0) >> 6);
    if (width > 0 && height > 0) {
      return {
        width,
        height
      };
    }
  }
  return null;
}
function getImageDimensionsFromBase64(base64OrDataUrl) {
  try {
    let base64Data = base64OrDataUrl;
    if (base64OrDataUrl.startsWith('data:')) {
      base64Data = parseDataUrl(base64OrDataUrl).data;
    }
    const bytes = base64ToBytes(base64Data);
    return parsePngDimensions(bytes) || parseJpegDimensions(bytes) || parseWebpDimensions(bytes);
  } catch (error) {
    console.warn('⚠️ Failed to parse image dimensions:', error);
    return null;
  }
}
function toRatio(width, height) {
  if (!width || !height) return null;
  return Number((width / height).toFixed(4));
}
function mapAspectRatioForGemini(width, height) {
  const ratio = toRatio(width, height);
  if (!ratio) return null;
  const supportedRatios = [
    {
      value: '1:1',
      ratio: 1
    },
    {
      value: '2:3',
      ratio: 2 / 3
    },
    {
      value: '3:2',
      ratio: 3 / 2
    },
    {
      value: '3:4',
      ratio: 3 / 4
    },
    {
      value: '4:3',
      ratio: 4 / 3
    },
    {
      value: '4:5',
      ratio: 4 / 5
    },
    {
      value: '5:4',
      ratio: 5 / 4
    },
    {
      value: '9:16',
      ratio: 9 / 16
    },
    {
      value: '16:9',
      ratio: 16 / 9
    },
    {
      value: '21:9',
      ratio: 21 / 9
    }
  ];
  let nearest = null;
  let minDiff = Number.POSITIVE_INFINITY;
  for (const candidate of supportedRatios){
    const diff = Math.abs(candidate.ratio - ratio);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = candidate.value;
    }
  }
  return minDiff <= 0.05 ? nearest : null;
}
/**
 * Call Gemini API using REST endpoint (Deno-compatible)
 */ async function callGeminiAPI(parts, apiKey, model, options: any = {}) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const generationConfig: any = {
    responseModalities: options.responseModalities || [
      "IMAGE"
    ],
    candidateCount: options.candidateCount ?? 1,
    temperature: options.temperature ?? 0.7
  };
  // NOTE: gemini-3-pro-image requires the `imageConfig` shape for aspectRatio/imageSize.
  // The `responseFormat.image` shape (shown in some docs) REJECTS "2:3"/"4K" with a 400
  // INVALID_ARGUMENT — confirmed via live probe. Do NOT switch to responseFormat here.
  if (options.aspectRatio || options.imageSize) {
    generationConfig.imageConfig = {};
    if (options.aspectRatio) {
      generationConfig.imageConfig.aspectRatio = options.aspectRatio;
    }
    if (options.imageSize) {
      generationConfig.imageConfig.imageSize = options.imageSize;
    }
  }
  if (options.thinkingConfig) {
    generationConfig.thinkingConfig = options.thinkingConfig;
  }
  const payload = {
    contents: [
      {
        role: "user",
        parts: parts
      }
    ],
    generationConfig
  };
  console.log(`🔄 Calling Gemini API with model: ${model}`);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const json = await response.json();
  if (!response.ok) {
    console.error('❌ Gemini API error:', json);
    throw new Error(json.error?.message || `Gemini API error: ${response.status}`);
  }
  return json;
}

function extractFirstTextResponse(response) {
  if (response.promptFeedback?.blockReason) {
    const { blockReason, blockReasonMessage } = response.promptFeedback;
    throw new Error(`Request blocked: ${blockReason}. ${blockReasonMessage || ''}`);
  }
  const candidate = response.candidates?.[0];
  if (!candidate) {
    throw new Error('No candidates returned by AI model');
  }
  const textPart = candidate.content?.parts?.find((part)=>typeof part.text === 'string' && part.text.trim().length > 0);
  if (textPart?.text) {
    return textPart.text.trim();
  }
  throw new Error('No text returned in first candidate');
}

function parseJsonFromGeminiText(text) {
  try {
    return JSON.parse(text);
  } catch (_) {}
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    try {
      return JSON.parse(fencedMatch[1].trim());
    } catch (_) {}
  }
  const objectMatch = text.match(/\{[\s\S]*\}/);
  if (objectMatch?.[0]) {
    try {
      return JSON.parse(objectMatch[0]);
    } catch (_) {}
  }
  throw new Error('Unable to parse JSON from Gemini text response');
}
async function analyzeAvatarSourcePhoto({
  apiKey,
  model,
  photoBase64,
  profileGender
}) {
  const analysisResponse = await callGeminiAPI([
    createImagePart(photoBase64),
    {
      text: buildAvatarSourceAnalysisPrompt(profileGender)
    }
  ], apiKey, model, {
    responseModalities: [
      'TEXT'
    ],
    candidateCount: 1,
    temperature: 0.1
  });
  const analysisText = extractFirstTextResponse(analysisResponse);
  return normalizeAvatarSourceAnalysis(parseJsonFromGeminiText(analysisText));
}

function isEnabledSetting(name) {
  return (Deno.env.get(name) || '').trim().toLowerCase() === 'true';
}

async function performIdentityValidation({
  apiKey,
  validatorModel,
  baseAvatarBase64,
  generatedImageDataUrl,
  threshold
}) {
  const validatorPrompt = `Compare PERSON A (reference avatar) and PERSON B (generated try-on output).
Determine whether they are the same person.

Return ONLY strict JSON with this exact schema:
{"same_person": boolean, "confidence": number, "reason": string}

Rules:
- Confidence must be between 0 and 1.
- Use facial structure, skin tone, hairline/hair texture, and identity cues.
- Ignore clothing differences.
- Ignore differences in body POSE, stance, limb position, camera angle, and how the body is turned. The two images may show the same person standing differently or photographed from a different angle — this does NOT make them different people. Judge identity ONLY from face, skin tone, and hair.
- If uncertain, set same_person to false.`;
  const validatorResponse = await callGeminiAPI([
    createImagePart(baseAvatarBase64),
    createImagePart(generatedImageDataUrl),
    {
      text: validatorPrompt
    }
  ], apiKey, validatorModel, {
    responseModalities: [
      'TEXT'
    ],
    candidateCount: 1,
    temperature: 0.1
  });
  const validatorText = extractFirstTextResponse(validatorResponse);
  const parsed = parseJsonFromGeminiText(validatorText);
  const confidenceRaw = Number(parsed?.confidence);
  const confidence = Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(1, confidenceRaw)) : 0;
  const samePerson = parsed?.same_person === true;
  const reason = typeof parsed?.reason === 'string' && parsed.reason.trim().length > 0 ? parsed.reason.trim() : 'No reason provided';
  const validated = samePerson && confidence >= threshold;
  return {
    validated,
    samePerson,
    confidence,
    reason,
    raw: parsed
  };
}

function createTryOnError(message, code, status, details = null) {
  const error: any = new Error(message);
  error.code = code;
  error.status = status;
  error.details = details;
  return error;
}

function buildTryOnErrorResponse(error) {
  return new Response(JSON.stringify({
    success: false,
    error: error.message,
    code: error.code,
    status: error.status,
    details: error.details ?? null
  }), {
    status: error.status || 500,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

const AVAILABLE_TRYON_POSES = [
  'Standing, hands on hips',
  'Walking towards camera',
  'Leaning against a wall',
  'Sitting on a stool',
  'Jumping in the air',
  'Side profile view',
  'Arms crossed',
  'Arms open, palms up',
  'Hand in pocket, casual stance',
  'Looking over shoulder',
  'Dynamic contrapposto pose',
  'Power stance, feet shoulder-width apart',
  'Candid laughing, looking away from camera'
];

const AVAILABLE_TRYON_SCENES = TRYON_SCENE_CATALOG.map((scene)=>scene.id);

function buildUsageSummary(creditReservation, allowUnlimitedTryOns) {
  if (creditReservation) {
    return {
      tier: creditReservation.tier,
      remainingTryOns: creditReservation.remainingCredits,
      introPeriodActive: creditReservation.introPeriodActive
    };
  }
  if (allowUnlimitedTryOns) {
    return {
      tier: 'test-mode',
      remainingTryOns: 'unlimited',
      introPeriodActive: false
    };
  }
  return undefined;
}

function normalizeTryOnJobError(error) {
  const message = error instanceof Error ? error.message : String(error || 'Unknown error');
  const code = error?.code || (
    message.toLowerCase().includes('high demand') ||
    message.toLowerCase().includes('spikes in demand are usually temporary')
      ? 'GEMINI_HIGH_DEMAND'
      : undefined
  );
  const status = error?.status || (code === 'GEMINI_HIGH_DEMAND' ? 503 : 500);
  return { message, code, status };
}

function hasValidWidgetInternalSecret(candidate, expected) {
  return Boolean(candidate && expected && candidate === expected);
}

function getWidgetJobId(requestMetadata) {
  if (!requestMetadata || requestMetadata.source !== 'daily_widget') return null;
  return typeof requestMetadata.widgetJobId === 'string' && requestMetadata.widgetJobId.length > 0
    ? requestMetadata.widgetJobId
    : null;
}

function getWidgetFailureCode(normalized) {
  if (normalized.code) return normalized.code;
  const sourceImageMatch = String(normalized.message || '').match(/SOURCE_IMAGE_[A-Z_]+/);
  if (sourceImageMatch) return sourceImageMatch[0];
  return `HTTP_${normalized.status || 500}`;
}

function isWidgetActionRequiredFailure(errorCode) {
  return [
    'SOURCE_IMAGE_FETCH_FAILED',
    'SOURCE_IMAGE_UNAVAILABLE',
    'SOURCE_IMAGE_NOT_AN_IMAGE',
    'SOURCE_IMAGE_EMPTY',
    'GEMINI_CONTENT_BLOCKED',
  ].includes(errorCode);
}

async function markWidgetJobReady({ supabase, userId, tryonResultId, requestMetadata }) {
  const widgetJobId = getWidgetJobId(requestMetadata);
  if (!widgetJobId) return;

  const completedAt = new Date().toISOString();
  const { error } = await supabase
    .from('widget_tryon_jobs')
    .update({
      status: 'ready',
      tryon_result_id: tryonResultId,
      error_code: null,
      error_message: null,
      completed_at: completedAt,
      updated_at: completedAt
    })
    .eq('id', widgetJobId)
    .eq('user_id', userId);

  if (error) {
    console.error('⚠️ Failed to mark widget job ready:', error.message);
    return;
  }
}

async function markWidgetJobFailure({ supabase, userId, normalized, requestMetadata }) {
  const widgetJobId = getWidgetJobId(requestMetadata);
  if (!widgetJobId) return;

  const errorCode = getWidgetFailureCode(normalized);
  const { data: job, error: loadError } = await supabase
    .from('widget_tryon_jobs')
    .select('retry_count')
    .eq('id', widgetJobId)
    .eq('user_id', userId)
    .maybeSingle();

  if (loadError) {
    console.error('⚠️ Failed to load widget job before failure update:', loadError.message);
  }

  const retryCount = Number(job?.retry_count || 0);
  const actionRequired = isWidgetActionRequiredFailure(errorCode);
  const shouldRetry = !actionRequired && retryCount < 1;
  const now = new Date().toISOString();
  const update = {
    status: actionRequired ? 'needs_action' : shouldRetry ? 'scheduled' : 'failed',
    error_code: errorCode,
    error_message: normalized.message,
    updated_at: now,
    locked_at: shouldRetry ? null : undefined,
    due_at: shouldRetry ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : undefined,
    retry_count: shouldRetry ? retryCount + 1 : retryCount,
    completed_at: actionRequired || !shouldRetry ? now : null
  };

  const { error } = await supabase
    .from('widget_tryon_jobs')
    .update(update)
    .eq('id', widgetJobId)
    .eq('user_id', userId);

  if (error) {
    console.error('⚠️ Failed to mark widget job failure:', error.message);
    return;
  }

  if (actionRequired) {
    await sendExpoPushToUser(supabase, userId, {
      title: 'Daily try-on needs attention',
      body: "One item in today's planned look needs a usable image before try-on.",
      data: {
        source: 'daily_widget',
        errorCode,
        date: requestMetadata?.date || null
      },
      preferenceKey: 'tryOnNeedsAction'
    });
  }
}

// Records how closely a finished try-on matches the avatar. It runs after the
// result is saved, so it adds no wait and can never fail the user's try-on.
async function recordAdvisoryIdentityCheck({
  supabase,
  userId,
  tryonResultId,
  apiKey,
  validatorModel,
  baseAvatarBase64,
  generatedImageDataUrl,
  threshold
}) {
  try {
    const verdict = await performIdentityValidation({
      apiKey,
      validatorModel,
      baseAvatarBase64,
      generatedImageDataUrl,
      threshold
    });
    const { data, error: readError } = await supabase
      .from('virtual_tryon_results')
      .select('processing_metadata')
      .eq('id', tryonResultId)
      .eq('user_id', userId)
      .single();
    if (readError) {
      throw readError;
    }
    const metadata = data?.processing_metadata ?? {};
    const { error: updateError } = await supabase
      .from('virtual_tryon_results')
      .update({
        processing_metadata: {
          ...metadata,
          identity_lock: {
            ...(metadata.identity_lock ?? {}),
            same_person: verdict.samePerson,
            confidence: verdict.confidence,
            reason: verdict.reason,
            validated: verdict.validated,
            advisory: true
          }
        }
      })
      .eq('id', tryonResultId)
      .eq('user_id', userId);
    if (updateError) {
      throw updateError;
    }
  } catch (error) {
    console.warn('⚠️ Advisory identity check could not be recorded:', error?.message || error);
  }
}

async function processVirtualTryOnJob({
  supabase,
  userId,
  tryonResultId,
  creditReservation,
  geminiApiKey,
  tryonModel,
  tryonImageSize,
  tryonModelRouting,
  validatorModel,
  baseFrame,
  baseFrameLockTarget,
  targetAspectRatio,
  identityReferenceBase64,
  faceReferenceBase64,
  workingBaseImageBase64,
  workingBaseImageUrl,
  identityReferenceUrl,
  identityLockEnabled,
  identityLockStrict,
  identityLockThreshold,
  orderedClothingItems,
  executionPlan,
  resolvedWorkflowMode,
  poseDirective,
  requestMetadata,
}) {
  let finalTryonImageData = workingBaseImageBase64;
  let finalOutputFrame = baseFrame;
  const finalIdentityLockMetadata = {
    enabled: identityLockEnabled,
    strict: identityLockStrict,
    threshold: identityLockThreshold,
    same_person: null,
    confidence: null,
    reason: null,
    validator_model: validatorModel,
    validated: false
  };
  const garmentInputs = [];
  const passValidationSummary = [];

  try {
    console.log('🧵 Async virtual try-on job started:', tryonResultId);
    for (const pass of executionPlan.passes){
      const passResult = await executeTryOnPass({
        apiKey: geminiApiKey,
        model: tryonModel,
        imageSize: tryonImageSize,
        baseImageData: finalTryonImageData,
        baseFrame,
        targetAspectRatio,
        faceReferenceBase64,
        garments: pass.garments,
        passIndex: pass.passIndex,
        passCount: executionPlan.passCount,
        baseImageRole: pass.passIndex === 1 && workingBaseImageUrl === identityReferenceUrl ? 'avatar_reference' : 'tryon_canvas',
        // Bake the pose only on the FINAL pass so earlier passes apply garments
        // in the avatar's original stance, then the last pass re-poses once.
        poseDirective: pass.passIndex === executionPlan.passCount ? poseDirective : null,
      });
      finalTryonImageData = passResult.imageData;
      finalOutputFrame = passResult.outputFrame;
      garmentInputs.push(...passResult.garmentInputs);
      passValidationSummary.push({
        passLabel: pass.passLabel,
        ...passResult.passSummary
      });
    }

    const timestamp = Date.now();
    const filename = `${userId}/tryon_${timestamp}.png`;
    const base64Data = finalTryonImageData.split(',')[1];
    const binaryData = Uint8Array.from(atob(base64Data), (c)=>c.charCodeAt(0));
    const { error: uploadError } = await supabase.storage.from('tryon-results').upload(filename, binaryData, {
      contentType: 'image/png',
      upsert: false
    });
    if (uploadError) {
      throw new Error(`Failed to upload try-on result: ${uploadError.message}`);
    }

    const { data: { publicUrl } } = supabase.storage.from('tryon-results').getPublicUrl(filename);
    const { error: updateError } = await supabase.from('virtual_tryon_results').update({
      result_image_url: publicUrl,
      processing_status: 'completed',
      gemini_model_used: tryonModel,
      processing_metadata: {
        async_job: {
          status: 'completed',
          completed_at: new Date().toISOString()
        },
        base_frame: {
          width: baseFrame.width,
          height: baseFrame.height,
          ratio: toRatio(baseFrame.width, baseFrame.height)
        },
        output_frame: {
          width: finalOutputFrame.width,
          height: finalOutputFrame.height,
          ratio: toRatio(finalOutputFrame.width, finalOutputFrame.height)
        },
        garment_inputs: garmentInputs,
        processingStrategy: executionPlan.processingStrategy,
        passCount: executionPlan.passCount,
        pass_validation_summary: passValidationSummary,
        frame_lock: {
          ...baseFrameLockTarget,
          validated: true
        },
        identity_lock: finalIdentityLockMetadata,
        workflow_mode: resolvedWorkflowMode,
        gemini_aspect_ratio: targetAspectRatio,
        gemini_image_size: tryonImageSize || null,
        gemini_model_routing: tryonModelRouting || null,
        source_avatar_url: workingBaseImageUrl,
        identity_reference_avatar_url: identityReferenceUrl,
        request_metadata: requestMetadata || null
      }
    }).eq('id', tryonResultId).eq('user_id', userId);

    if (updateError) {
      throw new Error(`Failed to update try-on result: ${updateError.message}`);
    }

    const { error: baseVariationError } = await supabase.from('virtual_tryon_variations').insert({
      user_id: userId,
      tryon_result_id: tryonResultId,
      variation_type: 'base',
      variation_value: 'Original',
      image_url: publicUrl,
      metadata: {
        async_job: {
          status: 'completed'
        },
        base_frame: {
          width: baseFrame.width,
          height: baseFrame.height,
          ratio: toRatio(baseFrame.width, baseFrame.height)
        },
        output_frame: {
          width: finalOutputFrame.width,
          height: finalOutputFrame.height,
          ratio: toRatio(finalOutputFrame.width, finalOutputFrame.height)
        },
        garment_inputs: garmentInputs,
        processingStrategy: executionPlan.processingStrategy,
        passCount: executionPlan.passCount,
        source_avatar_url: workingBaseImageUrl,
        identity_reference_avatar_url: identityReferenceUrl,
        request_metadata: requestMetadata || null
      }
    });

    if (baseVariationError) {
      console.error('⚠️ Failed to persist base variation snapshot:', {
        tryonResultId,
        error: baseVariationError.message
      });
    }

    await markWidgetJobReady({
      supabase,
      userId,
      tryonResultId,
      requestMetadata
    });

    if (identityLockEnabled) {
      await recordAdvisoryIdentityCheck({
        supabase,
        userId,
        tryonResultId,
        apiKey: geminiApiKey,
        validatorModel,
        baseAvatarBase64: identityReferenceBase64,
        generatedImageDataUrl: finalTryonImageData,
        threshold: identityLockThreshold
      });
    }

    console.log('✅ Async virtual try-on job completed:', tryonResultId);
  } catch (error) {
    const normalized = normalizeTryOnJobError(error);
    console.error('❌ Async virtual try-on job failed:', {
      tryonResultId,
      error: normalized.message,
      code: normalized.code,
      status: normalized.status
    });

    if (creditReservation) {
      try {
        await refundTryOnCredit(supabase, creditReservation);
        console.log('💰 Refunded try-on credit due to async job failure');
      } catch (refundError) {
        console.error('❌ Failed to refund try-on credit after async job failure:', refundError);
      }
    }

    await supabase.from('virtual_tryon_results').update({
      processing_status: 'failed',
      processing_metadata: {
        async_job: {
          status: 'failed',
          failed_at: new Date().toISOString(),
          error: normalized.message,
          code: normalized.code,
          http_status: normalized.status
        },
        base_frame: {
          width: baseFrame.width,
          height: baseFrame.height,
          ratio: toRatio(baseFrame.width, baseFrame.height)
        },
        output_frame: null,
        garment_inputs: [],
        processingStrategy: executionPlan.processingStrategy,
        passCount: executionPlan.passCount,
        pass_validation_summary: passValidationSummary,
        frame_lock: {
          ...baseFrameLockTarget,
          validated: true
        },
        identity_lock: finalIdentityLockMetadata,
        workflow_mode: resolvedWorkflowMode,
        gemini_aspect_ratio: targetAspectRatio,
        gemini_image_size: tryonImageSize || null,
        gemini_model_routing: tryonModelRouting || null,
        source_avatar_url: workingBaseImageUrl,
        identity_reference_avatar_url: identityReferenceUrl,
        request_metadata: requestMetadata || null
      }
    }).eq('id', tryonResultId).eq('user_id', userId);

    await markWidgetJobFailure({
      supabase,
      userId,
      normalized,
      requestMetadata
    });
  }
}

async function executeTryOnPass({
  apiKey,
  model,
  imageSize,
  baseImageData,
  baseFrame,
  targetAspectRatio,
  faceReferenceBase64,
  garments,
  passIndex,
  passCount,
  baseImageRole,
  poseDirective
}) {
  // Extra product views (back/side/detail) per garment, within a per-pass budget, in garment order.
  let detailBudget = MAX_DETAIL_VIEWS_PER_PASS;
  const detailUrlsByGarment = garments.map((garment)=>{
    const urls = Array.isArray(garment.detailImageUrls)
      ? garment.detailImageUrls.filter((u)=>typeof u === 'string' && /^https:\/\//.test(u)).slice(0, MAX_DETAIL_VIEWS_PER_GARMENT)
      : [];
    const taken = urls.slice(0, Math.max(0, detailBudget));
    detailBudget -= taken.length;
    return taken;
  });
  const preparedGarments = await Promise.all(garments.map(async (garment, index)=>{
    let base64Data;
    if (garment.imageBase64) {
      base64Data = garment.imageBase64;
    } else if (garment.imageUrl) {
      base64Data = await urlToBase64(garment.imageUrl);
    } else {
      throw new Error('Garment must have either imageBase64 or imageUrl');
    }
    const parsedDimensions = getImageDimensionsFromBase64(base64Data);
    const providedDimensions = garment.inputDimensions && typeof garment.inputDimensions === 'object' ? garment.inputDimensions : null;
    const garmentFrame = {
      width: providedDimensions?.width ?? parsedDimensions?.width ?? null,
      height: providedDimensions?.height ?? parsedDimensions?.height ?? null,
      ratio: providedDimensions?.ratio ?? (parsedDimensions?.width && parsedDimensions?.height ? toRatio(parsedDimensions.width, parsedDimensions.height) : null)
    };
    const normalizedInputSource = garment.inputSource === 'flat_lay' ? 'flat_lay' : 'original';

    // Optional on-model fit reference. The primary garment image is the source
    // of truth; this second image is a drape/length/silhouette hint only.
    // Fetching it must be NON-FATAL: a stale/expired reference URL degrades the
    // garment to single-image rather than failing the whole try-on. urlToBase64
    // already guards against 404/non-image bodies, so any throw here is treated
    // as "no usable reference" and swallowed.
    const wantsReference = garment.referenceRole === 'fit_reference' && !!garment.referenceImageUrl;
    let referencePart = null;
    let hasReferenceImage = false;
    if (wantsReference) {
      try {
        const referenceBase64 = await urlToBase64(garment.referenceImageUrl);
        referencePart = createImagePart(referenceBase64);
        hasReferenceImage = true;
      } catch (referenceError) {
        console.warn(`⚠️ Fit reference unavailable for garment ${index + 1} (${garment.name || 'unnamed'}); falling back to single image:`, referenceError?.message || referenceError);
      }
    }

    // Parts are ordered primary-then-reference so the flattened array matches
    // the ordinal numbering produced by buildTryOnPrompt exactly.
    const parts = hasReferenceImage ? [createImagePart(base64Data), referencePart] : [createImagePart(base64Data)];

    // Extra views are best-effort like the fit reference: one that will not load is dropped.
    const detailParts = [];
    for (const url of detailUrlsByGarment[index]) {
      try {
        detailParts.push(createImagePart(await urlToBase64(url)));
      } catch (detailError) {
        console.warn(`⚠️ Detail view unavailable for garment ${index + 1}; skipping:`, detailError?.message || detailError);
      }
    }
    parts.push(...detailParts);

    return {
      parts,
      input: {
        index: index + 1,
        name: garment.name || `Garment ${index + 1}`,
        category: garment.category,
        accessoryType: garment.accessoryType,
        source: normalizedInputSource,
        width: garmentFrame.width,
        height: garmentFrame.height,
        ratio: garmentFrame.ratio,
        imageUrl: garment.imageUrl || null,
        referenceRole: hasReferenceImage ? 'fit_reference' : null,
        hasReferenceImage,
        detailViewCount: detailParts.length
      }
    };
  }));

  const garmentParts = preparedGarments.flatMap((garment)=>garment.parts);
  const garmentInputs = preparedGarments.map((garment)=>garment.input);
  const prompt = buildTryOnPrompt({
    garments: garmentInputs,
    baseFrame,
    passIndex,
    passCount,
    baseImageRole,
    poseDirective,
    hasFaceReference: !!faceReferenceBase64
  });

  console.log(`🪄 Executing try-on pass ${passIndex}/${passCount}`, {
    baseImageRole,
    garmentCategories: garmentInputs.map((item)=>item.category),
    garmentNames: garmentInputs.map((item)=>item.name)
  });

  const geminiResp = await callGeminiAPI([
    createImagePart(baseImageData),
    // Position 2 when present: close-up identity reference. Order must match
    // the ordinals produced by buildTryOnPrompt exactly.
    ...(faceReferenceBase64 ? [createImagePart(faceReferenceBase64)] : []),
    ...garmentParts,
    {
      text: prompt
    }
  ], apiKey, model, {
    aspectRatio: targetAspectRatio || undefined,
    imageSize: imageSize || undefined,
    responseModalities: [
      'IMAGE'
    ],
    candidateCount: 1,
    temperature: 0.1
  });

  const tryonImageData = extractFinalImageFromResponse(geminiResp);
  const outputFrame = getImageDimensionsFromBase64(tryonImageData);
  if (!outputFrame?.width || !outputFrame?.height) {
    throw new Error('Unable to determine generated output dimensions for frame lock validation');
  }

  const frameLockValidation = validateFrameLock({
    source: baseFrame,
    output: outputFrame,
    requestedAspectRatio: targetAspectRatio
  });

  if (!frameLockValidation.valid) {
    throw createTryOnError('Generated image does not match required frame lock', 'FRAME_LOCK_MISMATCH', 422, {
      passIndex,
      frameLockValidation
    });
  }

  return {
    imageData: tryonImageData,
    garmentInputs,
    outputFrame,
    passSummary: {
      passIndex,
      baseImageRole,
      garmentCategories: garmentInputs.map((item)=>item.category),
      garmentNames: garmentInputs.map((item)=>item.name),
      frameLock: frameLockValidation,
      outputFrame: {
        width: outputFrame.width,
        height: outputFrame.height,
        ratio: toRatio(outputFrame.width, outputFrame.height)
      }
    }
  };
}
// =====================================
// Main Handler
// =====================================
serve(async (req)=>{
  // 🧪 Test-mode override: set ALLOW_UNLIMITED_TRYONS=true in secrets to bypass credit limits
  const allowUnlimitedTryOns = (Deno.env.get('ALLOW_UNLIMITED_TRYONS') || '').toLowerCase() === 'true';
  const DEFAULT_IMAGE_MODEL = (Deno.env.get('GEMINI_IMAGE_MODEL') || 'gemini-3-pro-image').trim();
  const DEFAULT_TRYON_MODEL = (Deno.env.get('GEMINI_TRYON_MODEL') || 'gemini-3-pro-image').trim();
  const SINGLE_ITEM_TRYON_MODEL = (Deno.env.get('GEMINI_SINGLE_ITEM_TRYON_MODEL') || Deno.env.get('GEMINI_TRYON_MODEL') || 'gemini-3-pro-image').trim();
  const HIGH_QUALITY_TRYON_MODEL = (Deno.env.get('GEMINI_HIGH_QUALITY_TRYON_MODEL') || 'gemini-3-pro-image').trim();
  const SET_TRYON_MODEL = (Deno.env.get('GEMINI_SET_TRYON_MODEL') || HIGH_QUALITY_TRYON_MODEL).trim();
  const MULTI_ITEM_TRYON_MODEL = (Deno.env.get('GEMINI_MULTI_ITEM_TRYON_MODEL') || 'gemini-3-pro-image').trim();
  const HIGH_QUALITY_IMAGE_SIZE = (Deno.env.get('GEMINI_HIGH_QUALITY_IMAGE_SIZE') || '4K').trim();
  const VARIATION_IMAGE_SIZE = (Deno.env.get('GEMINI_VARIATION_IMAGE_SIZE') || '1K').trim();
  const OPENAI_AVATAR_MODEL = (Deno.env.get('OPENAI_AVATAR_MODEL') || 'gpt-image-2').trim();
  const OPENAI_AVATAR_SIZE = (Deno.env.get('OPENAI_AVATAR_SIZE') || '1024x1536').trim();
  const OPENAI_AVATAR_QUALITY = (Deno.env.get('OPENAI_AVATAR_QUALITY') || 'medium').trim();
  const AVATAR_ANALYSIS_MODEL = (Deno.env.get('GEMINI_AVATAR_ANALYSIS_MODEL') || Deno.env.get('GEMINI_IDENTITY_VALIDATOR_MODEL') || 'gemini-2.5-flash').trim();
  const DEFAULT_VARIATION_MODEL = (Deno.env.get('GEMINI_VARIATION_MODEL') || 'gemini-2.5-flash-image').trim();
  const POSE_SCENE_VARIATION_MODEL = (Deno.env.get('GEMINI_POSE_SCENE_VARIATION_MODEL') || DEFAULT_TRYON_MODEL).trim();
  // CORS headers
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-widget-internal-secret'
      }
    });
  }
  let creditReservation = null;
  let variationReservation = null;
  let supabase = null;
  let currentUserId = null;
  let currentRequestMetadata = null;
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    // Parse request body before auth so trusted scheduler calls can supply the
    // target user ID without a user JWT. Public requests still ignore body.userId.
    const body = await req.json();
    const { operation } = body;
    currentRequestMetadata = body.requestMetadata || null;
    const widgetInternalSecret = Deno.env.get('WIDGET_TRYON_INTERNAL_SECRET');
    const isTrustedWidgetRequest =
      operation === 'virtual_tryon' &&
      hasValidWidgetInternalSecret(req.headers.get('x-widget-internal-secret'), widgetInternalSecret);

    let userId;
    if (isTrustedWidgetRequest) {
      if (!body.userId) {
        return new Response(
          JSON.stringify({ success: false, error: 'userId is required for trusted widget try-on requests' }),
          { status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
        );
      }
      userId = body.userId;
    } else {
      // --- Authentication: verify the caller's JWT ---
      const authHeader = req.headers.get('Authorization');
      if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
        return new Response(
          JSON.stringify({ success: false, error: 'Authentication required' }),
          { status: 401, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
        );
      }

      const authClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: { user }, error: userError } = await authClient.auth.getUser();
      if (userError || !user) {
        return new Response(
          JSON.stringify({ success: false, error: 'Authentication invalid or expired' }),
          { status: 401, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
        );
      }

      // Use the authenticated user's ID — never trust client-supplied userId
      userId = user.id;
    }
    currentUserId = userId;

    // Initialize Supabase client with service role for database operations
    supabase = createClient(supabaseUrl, supabaseServiceKey);
    // Initialize Gemini AI
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY') || Deno.env.get('EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY');
    if (!geminiApiKey) {
      throw new Error('GEMINI_API_KEY not configured');
    }
    console.log(`🚀 Processing ${operation} for user ${userId}${isTrustedWidgetRequest ? ' (trusted widget)' : ''}`);
    // =====================================
    // Operation: Analyze Avatar Source
    // =====================================
    if (operation === 'analyze_avatar_source') {
      const { userPhotoBase64, userPhotoUrl } = body;
      if (!userPhotoBase64 && !userPhotoUrl) {
        throw new Error('Either userPhotoBase64 or userPhotoUrl is required for analyze_avatar_source operation');
      }

      let photoBase64;
      if (userPhotoUrl) {
        console.log('📥 Fetching avatar source for analysis:', userPhotoUrl.substring(0, 60) + '...');
        photoBase64 = await urlToBase64(userPhotoUrl);
      } else {
        photoBase64 = userPhotoBase64;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('gender')
        .eq('id', userId)
        .maybeSingle();
      const avatarSourceAnalysis = await analyzeAvatarSourcePhoto({
        apiKey: geminiApiKey,
        model: AVATAR_ANALYSIS_MODEL,
        photoBase64,
        profileGender: profile?.gender
      });
      const resolvedPromptGender = resolveAvatarPromptGender({
        profileGender: profile?.gender,
        detectedPresentation: avatarSourceAnalysis.detected_presentation,
        confidence: avatarSourceAnalysis.confidence
      });

      return new Response(JSON.stringify({
        success: true,
        data: {
          avatarSourceAnalysis,
          resolvedPromptGender,
          profileGender: profile?.gender ?? null,
          avatarAnalysisModel: AVATAR_ANALYSIS_MODEL
        }
      }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
    // =====================================
    // Operation: Create Avatar
    // =====================================
    if (operation === 'create_avatar') {
      const { userPhotoBase64, userPhotoUrl } = body;
      if (!userPhotoBase64 && !userPhotoUrl) {
        throw new Error('Either userPhotoBase64 or userPhotoUrl is required for create_avatar operation');
      }
      console.log('🎨 Creating avatar from user photo');
      // Handle both URL and base64 input (like virtual_tryon does)
      let photoBase64;
      if (userPhotoUrl) {
        console.log('📥 Fetching photo from URL:', userPhotoUrl.substring(0, 60) + '...');
        photoBase64 = await urlToBase64(userPhotoUrl);
      } else {
        photoBase64 = userPhotoBase64;
      }
      // Avatars are made from the single full-body photo only. A separate
      // selfie or side/back views blended two faces and shortened the neck
      // in testing, so they are no longer sent to the image model.
      const openAIReferenceImages = [userPhotoUrl
        ? await fetchOpenAICompatibleImageDataUrl(userPhotoUrl)
        : ensureImageDataUrl(photoBase64)];
      const attachedReferenceViews = { face: false, side: false, back: false };
      const { data: profile } = await supabase
        .from('profiles')
        .select('gender')
        .eq('id', userId)
        .maybeSingle();
      const avatarSourceAnalysis = body.avatarSourceAnalysis
        ? normalizeAvatarSourceAnalysis(body.avatarSourceAnalysis)
        : await analyzeAvatarSourcePhoto({
          apiKey: geminiApiKey,
          model: AVATAR_ANALYSIS_MODEL,
          photoBase64,
          profileGender: profile?.gender
        });
      const gender = resolveAvatarPromptGender({
        profileGender: profile?.gender,
        detectedPresentation: avatarSourceAnalysis.detected_presentation,
        confidence: avatarSourceAnalysis.confidence
      });
      console.log('🚻 Avatar presentation resolved:', {
        gender,
        profileGender: profile?.gender ?? null,
        detectedPresentation: avatarSourceAnalysis.detected_presentation,
        confidence: avatarSourceAnalysis.confidence
      });
      if (body.modelPrompt) {
        console.log('📝 Custom model prompt provided, merging with gender-specific requirements');
      }
      const prompt = buildBodyOnlyAvatarPrompt({ gender, override: body.modelPrompt, sourceAnalysis: avatarSourceAnalysis });
      console.log('🧾 Final avatar prompt preview:', prompt.substring(0, 120) + '...');

      const generateAvatarAttempt = () => generateOpenAIAvatar({
        apiKey: Deno.env.get('OPENAI_API_KEY') || '',
        prompt,
        imageDataUrls: openAIReferenceImages,
        model: OPENAI_AVATAR_MODEL,
        size: OPENAI_AVATAR_SIZE,
        quality: OPENAI_AVATAR_QUALITY,
      });
      const avatarIdentityValidatorModel = (Deno.env.get('GEMINI_IDENTITY_VALIDATOR_MODEL') || '').trim() || 'gemini-2.5-flash';
      const avatarIdentityThresholdRaw = Number(Deno.env.get('AVATAR_IDENTITY_THRESHOLD'));
      const avatarIdentityThreshold = Number.isFinite(avatarIdentityThresholdRaw) ? Math.max(0, Math.min(1, avatarIdentityThresholdRaw)) : 0.75;
      // Judge identity against the same photo the image model saw.
      const identityReferenceDataUrl = openAIReferenceImages[0];
      let avatarImageData = await generateAvatarAttempt();
      let avatarAttemptCount = 1;
      let avatarIdentityScore = null;
      let avatarIdentityValidated = null;
      let avatarIdentityReason = null;
      let avatarIdentityScoringFailed = false;
      try {
        const validateAvatarAttempt = (imageData) => performIdentityValidation({
          apiKey: geminiApiKey,
          validatorModel: avatarIdentityValidatorModel,
          baseAvatarBase64: identityReferenceDataUrl,
          generatedImageDataUrl: imageData,
          threshold: avatarIdentityThreshold
        });
        let verdict = await validateAvatarAttempt(avatarImageData);
        console.log('🧬 Avatar identity check (attempt 1):', { validated: verdict.validated, confidence: verdict.confidence, reason: verdict.reason });
        if (!verdict.validated) {
          console.warn('⚠️ Avatar identity below threshold, regenerating once');
          const retryImageData = await generateAvatarAttempt();
          avatarAttemptCount = 2;
          const retryVerdict = await validateAvatarAttempt(retryImageData);
          console.log('🧬 Avatar identity check (attempt 2):', { validated: retryVerdict.validated, confidence: retryVerdict.confidence, reason: retryVerdict.reason });
          if (shouldPreferRetryIdentityAttempt(verdict, retryVerdict)) {
            avatarImageData = retryImageData;
            verdict = retryVerdict;
          }
        }
        avatarIdentityScore = verdict.confidence;
        avatarIdentityValidated = verdict.validated;
        avatarIdentityReason = verdict.reason;
      } catch (identityError) {
        avatarIdentityScoringFailed = true;
        console.warn('⚠️ Avatar identity validation errored, keeping current attempt:', identityError?.message || identityError);
      }
      // Upload avatar to Supabase Storage
      const timestamp = Date.now();
      const filename = `${userId}/avatar_${timestamp}.png`;
      // Convert data URL to blob
      const base64Data = avatarImageData.split(',')[1];
      const binaryData = Uint8Array.from(atob(base64Data), (c)=>c.charCodeAt(0));
      const { data: uploadData, error: uploadError } = await supabase.storage.from('avatars').upload(filename, binaryData, {
        contentType: 'image/png',
        upsert: false
      });
      if (uploadError) {
        throw new Error(`Failed to upload avatar: ${uploadError.message}`);
      }
      // Get public URL
      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filename);
      // Save avatar to database
      const { data: avatarData, error: dbError } = await supabase.from('user_avatars').insert({
        user_id: userId,
        avatar_url: publicUrl,
        original_image_url: userPhotoUrl || null,
        avatar_type: 'ai_generated',
        is_primary: false,
        processing_status: 'completed',
        gemini_model_used: OPENAI_AVATAR_MODEL,
        enhancement_metadata: {
          generation_provider: 'openai',
          generation_model: OPENAI_AVATAR_MODEL,
          generation_quality: OPENAI_AVATAR_QUALITY,
          avatar_source_analysis: avatarSourceAnalysis,
          profile_gender: profile?.gender ?? null,
          resolved_prompt_gender: gender,
          avatar_analysis_model: AVATAR_ANALYSIS_MODEL,
          avatar_image_size: OPENAI_AVATAR_SIZE,
          prompt_version: AVATAR_PROMPT_VERSION,
          identity_score: avatarIdentityScore,
          identity_threshold: avatarIdentityThreshold,
          identity_validated: avatarIdentityValidated,
          identity_reason: avatarIdentityReason,
          identity_validator_model: avatarIdentityValidatorModel,
          identity_scoring_failed: avatarIdentityScoringFailed,
          attempt_count: avatarAttemptCount,
          side_photo_url: body.sidePhotoUrl || null,
          back_photo_url: body.backPhotoUrl || null,
          face_photo_url: body.facePhotoUrl || null,
          face_reference_attached: attachedReferenceViews.face,
          side_reference_attached: attachedReferenceViews.side,
          back_reference_attached: attachedReferenceViews.back,
        }
      }).select().single();
      let finalAvatarId;
      if (dbError) {
        console.error('⚠️ Failed to save avatar to database:', dbError);
        // Use filename as fallback ID if database insert fails
        finalAvatarId = `temp_${filename}`;
        console.log('⚠️ Using temporary avatar ID:', finalAvatarId);
      } else {
        finalAvatarId = avatarData.id;
        console.log('✅ Avatar created successfully and saved to database');
      }
      return new Response(JSON.stringify({
        success: true,
        message: 'Avatar created successfully',
        data: {
          avatarId: finalAvatarId,
          avatarUrl: publicUrl,
          avatarSourceAnalysis,
          resolvedPromptGender: gender,
          avatarImageSize: OPENAI_AVATAR_SIZE
        }
      }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    } else if (operation === 'virtual_tryon') {
      const { avatarId, avatarUrl, clothingItems, workflowMode, identityLock } = body;
      // Optional pose to bake into the result (e.g. gender-based default). Plain
      // text; trimmed and length-capped defensively before it reaches the prompt.
      const poseDirective = typeof body?.poseDirective === 'string' && body.poseDirective.trim()
        ? body.poseDirective.trim().slice(0, 300)
        : null;
      if (!avatarId || !clothingItems || clothingItems.length === 0) {
        throw new Error('avatarId and clothingItems are required for virtual_tryon operation');
      }
      const resolvedWorkflowMode = workflowMode === 'one_shot_outfit' ? 'one_shot_outfit' : 'legacy';
      const identityLockEnabled = identityLock?.enabled !== false;
      const identityLockStrict = identityLock?.strict !== false;
      const identityLockThresholdRaw = Number(identityLock?.minConfidence);
      const identityLockThreshold = Number.isFinite(identityLockThresholdRaw) ? Math.max(0, Math.min(1, identityLockThresholdRaw)) : 0.85;
      const identityValidatorModel = (Deno.env.get('GEMINI_IDENTITY_VALIDATOR_MODEL') || '').trim() || 'gemini-2.5-flash';
      console.log(`🎯 Performing virtual try-on with ${clothingItems.length} items`);
      // ✅ Consume try-on credit (unless test-mode override is enabled)
      if (allowUnlimitedTryOns) {
        console.log('🧪 ALLOW_UNLIMITED_TRYONS enabled — skipping credit reservation');
      } else {
        try {
          creditReservation = await consumeTryOnCredit(supabase, userId);
          console.log('✅ Reserved try-on credit for user:', userId, 'remaining credits:', creditReservation.remainingCredits);
        } catch (creditError) {
          const errorMessage = creditError instanceof Error ? creditError.message : 'TRYON_CREDIT_ERROR';
          console.warn('⚠️ Failed to reserve try-on credit:', errorMessage);
          let status = 500;
          let userFacingMessage = 'Unable to reserve try-on credit. Please try again later.';
          if (errorMessage === 'TRYON_LIMIT_EXCEEDED') {
            status = 402;
            userFacingMessage = 'You have reached your monthly try-on limit. Upgrade to unlock more credits.';
          } else if (errorMessage === 'TRYON_HOURLY_RATE_LIMIT') {
            status = 429;
            userFacingMessage = 'You are moving too fast. Please wait a bit before starting another try-on.';
          } else if (errorMessage === 'TRYON_DAILY_RATE_LIMIT') {
            status = 429;
            userFacingMessage = 'You have reached today\'s try-on limit. Come back tomorrow or upgrade your plan.';
          } else if (errorMessage === 'NO_USAGE_BALANCE') {
            status = 402;
            userFacingMessage = 'No active plan found. Please subscribe or wait for your plan to activate.';
          }
          return new Response(JSON.stringify({
            success: false,
            error: userFacingMessage,
            code: errorMessage
          }), {
            status,
            headers: {
              'Content-Type': 'application/json',
              'Access-Control-Allow-Origin': '*'
            }
          });
        }
      }

      console.log('🔍 Fetching avatar from database for try-on identity reference');
      const { data: avatarData, error: avatarError } = await supabase.from('user_avatars').select('avatar_url, original_image_url, enhancement_metadata').eq('id', avatarId).single();
      if (avatarError || !avatarData?.avatar_url) {
        throw new Error('Avatar not found');
      }

      const identityReferenceUrl = avatarData.avatar_url;
      const workingBaseImageUrl = avatarUrl || identityReferenceUrl;
      if (avatarUrl) {
        console.log('🎨 Using custom avatar URL for composite try-on canvas base');
      }

      const identityReferenceBase64 = await urlToBase64(identityReferenceUrl);
      // Tests on gemini-nano-banana-2.1 showed the avatar alone keeps identity,
      // so the close-up reference is only sent when this setting is enabled.
      const useFaceReference = isEnabledSetting('GEMINI_TRYON_FACE_REFERENCE');
      const facePhotoUrl = useFaceReference ? avatarData.enhancement_metadata?.face_photo_url || null : null;
      const faceReferenceUrl = useFaceReference ? facePhotoUrl || avatarData.original_image_url || null : null;
      const faceReferenceSource = useFaceReference
        ? (facePhotoUrl ? 'face_photo' : (avatarData.original_image_url ? 'original_photo' : null))
        : null;
      let faceReferenceBase64 = null;
      if (faceReferenceUrl) {
        try {
          faceReferenceBase64 = await urlToBase64(faceReferenceUrl);
          console.log('🧬 Face identity reference attached:', { source: faceReferenceSource });
        } catch (faceReferenceError) {
          console.warn('⚠️ Face identity reference unavailable, continuing without it:', faceReferenceError?.message || faceReferenceError);
        }
      }
      const faceReferenceMetadata = faceReferenceSource
        ? { source: faceReferenceSource, attached: !!faceReferenceBase64 }
        : null;
      const workingBaseImageBase64 = workingBaseImageUrl === identityReferenceUrl
        ? identityReferenceBase64
        : await urlToBase64(workingBaseImageUrl);
      const baseFrame = getImageDimensionsFromBase64(workingBaseImageBase64);
      if (!baseFrame?.width || !baseFrame?.height) {
        throw new Error('Unable to determine base avatar dimensions for frame lock');
      }
      const targetAspectRatio = mapAspectRatioForGemini(baseFrame.width, baseFrame.height);
      const orderedClothingItems = sortGarmentsForLayering(clothingItems);
      const executionPlan = planTryOnPasses(orderedClothingItems, {
        allowTwoPass: isEnabledSetting('GEMINI_TRYON_TWO_PASS')
      });
      const tryonModelRouting = selectTryOnModelRouting({
        garments: orderedClothingItems,
        qualityMode: body.qualityMode === 'high_quality' ? 'high_quality' : 'fast',
        config: {
          singleItemModel: SINGLE_ITEM_TRYON_MODEL,
          highQualityModel: HIGH_QUALITY_TRYON_MODEL,
          setModel: SET_TRYON_MODEL,
          multiItemModel: MULTI_ITEM_TRYON_MODEL,
          highQualityImageSize: HIGH_QUALITY_IMAGE_SIZE
        }
      });
      const baseFrameLockTarget = validateFrameLock({
        source: baseFrame,
        output: baseFrame,
        requestedAspectRatio: targetAspectRatio
      });

      console.log('📏 MODEL (Avatar) Image Info:', {
        avatarId,
        avatarUrl: workingBaseImageUrl,
        identityReferenceUrl,
        isComposite: !!avatarUrl,
        workflowMode: resolvedWorkflowMode,
        base64Length: workingBaseImageBase64.length,
        width: baseFrame.width,
        height: baseFrame.height,
        ratio: toRatio(baseFrame.width, baseFrame.height),
        geminiAspectRatio: targetAspectRatio,
        processingStrategy: executionPlan.processingStrategy,
        passCount: executionPlan.passCount,
        modelRouting: tryonModelRouting,
        identityLock: {
          enabled: identityLockEnabled,
          strict: identityLockStrict,
          threshold: identityLockThreshold
        },
        note: 'Output dimensions MUST match this model image'
      });
      console.log('🧭 Try-on execution plan:', {
        processingStrategy: executionPlan.processingStrategy,
        passCount: executionPlan.passCount,
        modelRouting: tryonModelRouting,
        passes: executionPlan.passes.map((pass)=>({
          passIndex: pass.passIndex,
          passLabel: pass.passLabel,
          categories: pass.garments.map((garment)=>garment.category)
        }))
      });

      const initialIdentityLockMetadata = {
        enabled: identityLockEnabled,
        strict: identityLockStrict,
        threshold: identityLockThreshold,
        same_person: null,
        confidence: null,
        reason: null,
        validator_model: identityValidatorModel,
        validated: false
      };

      // Create a durable row before the long Gemini work starts. The client can
      // poll this row instead of holding a foreground HTTP request open.
      const { data: tryonData, error: dbError } = await supabase.from('virtual_tryon_results').insert({
        user_id: userId,
        avatar_id: avatarId,
        base_tryon_result_id: body.baseTryOnResultId || null,
        clothing_item_data: {
          items: orderedClothingItems,
          totalItems: orderedClothingItems.length
        },
        result_image_url: null,
        processing_status: 'processing',
        gemini_model_used: tryonModelRouting.model,
        processing_metadata: buildQueuedTryOnMetadata({
          baseFrame,
          executionPlan,
          frameLockTarget: baseFrameLockTarget,
          identityLock: initialIdentityLockMetadata,
          workflowMode: resolvedWorkflowMode,
          targetAspectRatio,
          sourceAvatarUrl: workingBaseImageUrl,
          identityReferenceAvatarUrl: identityReferenceUrl,
          requestMetadata: {
            ...(body.requestMetadata || {}),
            modelRouting: tryonModelRouting,
            faceReference: faceReferenceMetadata,
          },
        }),
        supports_variations: true,
        available_poses: AVAILABLE_TRYON_POSES,
        available_scenes: AVAILABLE_TRYON_SCENES
      }).select().single();
      if (dbError) {
        throw new Error(`Failed to queue try-on result: ${dbError.message}`);
      }

      const backgroundJob = processVirtualTryOnJob({
        supabase,
        userId,
        tryonResultId: tryonData.id,
        creditReservation,
        geminiApiKey,
        tryonModel: tryonModelRouting.model,
        tryonImageSize: tryonModelRouting.imageSize,
        tryonModelRouting,
        validatorModel: identityValidatorModel,
        baseFrame,
        baseFrameLockTarget,
        targetAspectRatio,
        identityReferenceBase64,
        faceReferenceBase64,
        workingBaseImageBase64,
        workingBaseImageUrl,
        identityReferenceUrl,
        identityLockEnabled,
        identityLockStrict,
        identityLockThreshold,
        orderedClothingItems,
        executionPlan,
        resolvedWorkflowMode,
        poseDirective,
        requestMetadata: {
          ...(body.requestMetadata || {}),
          modelRouting: tryonModelRouting,
          poseDirective,
          faceReference: faceReferenceMetadata,
        },
      });

      const edgeRuntime = (globalThis as any).EdgeRuntime;
      if (edgeRuntime?.waitUntil) {
        edgeRuntime.waitUntil(backgroundJob);
      } else {
        backgroundJob.catch((error)=>console.error('❌ Unhandled async try-on job error:', error));
      }

      const usageSummary = buildUsageSummary(creditReservation, allowUnlimitedTryOns);
      const responseData: any = {
        success: true,
        message: 'Virtual try-on queued successfully',
        data: {
          tryonResultId: tryonData.id,
          processingStatus: 'processing',
          background: true,
          processingStrategy: executionPlan.processingStrategy,
          passCount: executionPlan.passCount,
          modelRouting: tryonModelRouting,
          tryonData
        }
      };
      if (usageSummary) {
        responseData.usageSummary = usageSummary;
      }
      // Clear credit reservation after successful completion
      creditReservation = null;
      return new Response(JSON.stringify(responseData), {
        status: 202,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    } else if (operation === 'generate_variation') {
      const { baseImageUrl, targetPose, targetScene, targetAngle, targetColor, targetCategory, targetItemId, targetItemName } = body;
      if (!baseImageUrl) {
        throw new Error('baseImageUrl is required for generate_variation operation');
      }
      const sceneDefinition = targetScene ? getTryOnScene(targetScene) : null;
      if (targetScene && !sceneDefinition) {
        // Older app versions send free-text scene names instead of catalog ids;
        // fall back to the legacy text-prompted scene path for them.
        console.warn('⚠️ Unknown fixed scene id, using legacy text scene:', targetScene);
      }
      // New app versions ask the server to save the result itself, so a pose
      // change survives the app being backgrounded mid-request.
      let persistRequest = normalizePersistRequest(body);
      if (persistRequest && !(await userOwnsTryOnResult(supabase, userId, persistRequest.tryonResultId))) {
        console.warn('⚠️ Variation persist requested for a try-on the user does not own; not saving');
        persistRequest = null;
      }
      if (persistRequest) {
        const alreadySaved = await findPersistedVariation(supabase, persistRequest.tryonResultId, persistRequest.requestId);
        if (alreadySaved) {
          console.log('♻️ Variation already saved for this request; returning it without charging again');
          return new Response(JSON.stringify({
            success: true,
            message: 'Variation generated successfully',
            data: { variationImageUrl: alreadySaved.image_url, persisted: true, variation: alreadySaved }
          }), { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
        }
      }
      if (allowUnlimitedTryOns) {
        console.log('🧪 ALLOW_UNLIMITED_TRYONS — skipping variation credit');
      } else {
        try {
          variationReservation = await consumeVariationCredit(supabase, userId);
          console.log('✅ Reserved variation credit, remaining:', variationReservation.remainingCredits);
        } catch (creditError) {
          const msg = creditError instanceof Error ? creditError.message : 'VARIATION_CREDIT_ERROR';
          const status = (msg === 'VARIATION_LIMIT_EXCEEDED' || msg === 'NO_USAGE_BALANCE') ? 402 : 500;
          const userMsg = status === 402
            ? 'Variations are a Pro feature. Upgrade to change scene, pose, or color.'
            : 'Unable to reserve variation credit. Please try again later.';
          return new Response(JSON.stringify({ success: false, error: msg, message: userMsg }), {
            status,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          });
        }
      }
      const variationDb: any = supabase;
      const runVariation = async () => {
        console.log('🔄 Generating variation');
        const variationSource = await resolveVariationSourceUrl(variationDb, userId, baseImageUrl, variationTypeFromRequest(body), typeof body.tryonResultId === 'string' ? body.tryonResultId : null);
        if (variationSource.replacedSameType) {
          console.log('🖼️ Same kind of change as the current image; starting from the image before it');
        }
        const baseImageBase64 = await urlToBase64(variationSource.url);
        const scenePlateBase64 = sceneDefinition?.plateUrl
          ? await urlToBase64(sceneDefinition.plateUrl)
          : null;
        const usesMainVariationRoute = shouldUseMainVariationRoute({ targetPose, targetScene, targetColor });
        const variationFrame = usesMainVariationRoute ? getImageDimensionsFromBase64(baseImageBase64) : null;
        const variationAspectRatio = variationFrame?.width && variationFrame?.height
          ? mapAspectRatioForGemini(variationFrame.width, variationFrame.height)
          : null;
        const variationModel = usesMainVariationRoute ? POSE_SCENE_VARIATION_MODEL : DEFAULT_VARIATION_MODEL;
        console.log('🧭 Variation model routing:', {
          usesMainVariationRoute,
          model: variationModel,
          imageSize: usesMainVariationRoute ? VARIATION_IMAGE_SIZE : null,
          aspectRatio: variationAspectRatio,
        });
        const baseImagePart = createImagePart(baseImageBase64);
        const scenePlatePart = scenePlateBase64
          ? createImagePart(scenePlateBase64, 'image/png')
          : null;
        const prompt = buildTryOnVariationPrompt({
          targetPose,
          targetScene: sceneDefinition?.name || targetScene,
          targetAngle,
          targetColor,
          targetCategory,
          targetItemName,
          // Only claim a scene plate in the prompt when the plate image is actually attached.
          fixedScene: scenePlateBase64 ? sceneDefinition : null,
        });
        const geminiResp = await callGeminiAPI([
          baseImagePart,
          ...(scenePlatePart ? [scenePlatePart] : []),
          {
            text: prompt
          }
        ], geminiApiKey, variationModel, {
          responseModalities: [
            'IMAGE'
          ],
          candidateCount: 1,
          temperature: 0.1,
          aspectRatio: variationAspectRatio || undefined,
          imageSize: usesMainVariationRoute ? VARIATION_IMAGE_SIZE : undefined
        });
        const variationImageData = extractFinalImageFromResponse(geminiResp);
        // Upload variation to Supabase Storage
        const timestamp = Date.now();
        const filename = `${userId}/variation_${timestamp}.png`;
        const base64Data = variationImageData.split(',')[1];
        const binaryData = Uint8Array.from(atob(base64Data), (c)=>c.charCodeAt(0));
        const { data: uploadData, error: uploadError } = await variationDb.storage.from('tryon-results').upload(filename, binaryData, {
          contentType: 'image/png',
          upsert: false
        });
        if (uploadError) {
          throw new Error(`Failed to upload variation: ${uploadError.message}`);
        }
        const { data: { publicUrl } } = variationDb.storage.from('tryon-results').getPublicUrl(filename);
        console.log('✅ Variation generated successfully');
        let savedVariation = null;
        if (persistRequest) {
          const variationType = variationTypeFromRequest(body);
          if (variationType) {
            savedVariation = await persistVariation(variationDb, {
              userId,
              tryonResultId: persistRequest.tryonResultId,
              requestId: persistRequest.requestId,
              variationType,
              variationValue: typeof body.variationValue === 'string' ? body.variationValue : (targetPose || targetScene || targetColor || targetAngle || null),
              imageUrl: publicUrl,
              metadata: body.variationMetadata && typeof body.variationMetadata === 'object' ? body.variationMetadata : null,
            });
            console.log('💾 Variation saved to the try-on by the server');
          }
        }
        return { publicUrl, savedVariation };
      };
      // Keep running after the app disconnects (iOS suspends backgrounded apps),
      // the same way try-on jobs do, so the result and its save are not lost.
      const variationWork = runVariation();
      const variationEdgeRuntime = (globalThis as any).EdgeRuntime;
      if (variationEdgeRuntime?.waitUntil) {
        variationEdgeRuntime.waitUntil(variationWork.catch(() => undefined));
      }
      const { publicUrl, savedVariation } = await variationWork;
      return new Response(JSON.stringify({
        success: true,
        message: 'Variation generated successfully',
        data: {
          variationImageUrl: publicUrl,
          persisted: Boolean(savedVariation),
          variation: savedVariation
        }
      }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    } else {
      throw new Error(`Invalid operation: ${operation}`);
    }
  } catch (error) {
    console.error('❌ Edge function error:', error);
    // ✅ CRITICAL: Refund credit if try-on failed after reservation
    if (creditReservation && supabase) {
      await refundTryOnCredit(supabase, creditReservation);
      console.log('💰 Refunded try-on credit due to error');
      creditReservation = null;
    }
    if (variationReservation && supabase) {
      await refundVariationCredit(supabase, variationReservation);
      console.log('💰 Refunded variation credit due to error');
      variationReservation = null;
    }
    if (supabase && currentUserId && currentRequestMetadata) {
      await markWidgetJobFailure({
        supabase,
        userId: currentUserId,
        normalized: normalizeTryOnJobError(error),
        requestMetadata: currentRequestMetadata
      });
    }
    const errorMessage = error instanceof Error ? error.message : String(error || 'Unknown error');
    const normalizedMessage = errorMessage.toLowerCase();
    const isHighDemandError = normalizedMessage.includes('high demand') || normalizedMessage.includes('spikes in demand are usually temporary');
    if (isHighDemandError) {
      return new Response(JSON.stringify({
        success: false,
        message: 'Try-on model is currently busy. Please retry shortly.',
        error: errorMessage,
        code: 'GEMINI_HIGH_DEMAND',
        status: 503
      }), {
        status: 503,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Retry-After': '15'
        }
      });
    }
    // Source image could not be fetched/validated (stale/expired/404 URL or a
    // non-image body). This is a bad-input condition, not a server fault — return
    // 422 with a clear code so the client can prompt a re-run instead of showing
    // an opaque "non-2xx status code" error.
    if (errorMessage.startsWith('SOURCE_IMAGE_')) {
      return new Response(JSON.stringify({
        success: false,
        message: 'The source image is no longer available. Please re-run the try-on and try again.',
        error: errorMessage,
        code: 'SOURCE_IMAGE_UNAVAILABLE',
        status: 422
      }), {
        status: 422,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
    return new Response(JSON.stringify({
      success: false,
      message: 'An error occurred',
      error: errorMessage,
      status: 500
    }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
});
