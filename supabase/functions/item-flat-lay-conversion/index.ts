import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  ImageMagick,
  initializeImageMagick,
  MagickFormat,
  MagickGeometry,
} from 'npm:@imagemagick/magick-wasm@0.0.30'
import { extractGeminiItemSafety } from './safety.ts'
import {
  selectionToPixelCrop,
  validateSelection,
  type FlatLaySelection,
} from './selection.ts'
import {
  buildGarmentTarget,
  buildGarmentTargetInstruction,
  type GarmentTarget,
} from './garment-target.ts'

// Secure CORS configuration - only allow specific origins
const ALLOWED_ORIGINS = [
  'https://colorsoflife.app',
  'https://www.colorsoflife.app',
  'colorsoflife://', // Deep link scheme for mobile app
  // Development origins
  'exp://192.168', // Expo Go development (prefix match)
  'http://localhost:8081', // Expo web development
]

function getCorsHeaders(origin: string | null): Record<string, string> {
  // Check if origin is allowed
  const isAllowed = origin && ALLOWED_ORIGINS.some(allowed => {
    if (allowed.includes('192.168')) {
      // Allow any 192.168.*.* for Expo Go development
      return origin.startsWith('exp://192.168')
    }
    return origin === allowed || origin.startsWith(allowed)
  })

  return {
    'Access-Control-Allow-Origin': isAllowed && origin ? origin : 'https://colorsoflife.app',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Credentials': 'true',
  }
}

interface FlatLayConversionRequest {
  fashionItemId?: string;
  originalImageUrl: string;
  userId?: string; // Optional for anonymous requests
  itemKind?: 'piece' | 'outfit_set';
  members?: string[];
  selection?: FlatLaySelection;
}

// Best-effort: a failed lookup just means the prompt stays generic.
async function loadGarmentTarget(
  client: any,
  fashionItemId: string | undefined,
  selectionLabel: string | undefined,
): Promise<GarmentTarget | null> {
  let name: string | null = null
  let subCategory: string | null = null
  let category: string | null = null
  if (fashionItemId) {
    try {
      const { data } = await client
        .from('fashion_items')
        .select('name, style_attributes')
        .eq('id', fashionItemId)
        .maybeSingle()
      const attributes = data?.style_attributes || {}
      const analysis = attributes.ai_analysis || attributes.categorization?.analysis || {}
      name = data?.name ?? null
      subCategory = analysis.subCategory || attributes.categorization?.subCategory || null
      category = attributes.categorization?.categoryType || attributes.categoryType || analysis.category || null
    } catch (error) {
      console.warn('⚠️ Could not load garment details for the flat-lay prompt:', error)
    }
  }
  return buildGarmentTarget({ name, subCategory, category, label: selectionLabel })
}

let magickInitialization: Promise<void> | null = null

async function ensureImageMagickInitialized() {
  if (!magickInitialization) {
    magickInitialization = (async () => {
      const wasmBytes = await Deno.readFile(
        new URL('magick.wasm', import.meta.resolve('npm:@imagemagick/magick-wasm@0.0.30'))
      )
      await initializeImageMagick(wasmBytes)
    })()
  }
  await magickInitialization
}

async function urlToBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download source image: ${response.status} ${response.statusText}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function cropSelectedRegion(
  sourceBytes: Uint8Array,
  selection: FlatLaySelection
): Promise<Uint8Array> {
  const bbox = validateSelection(selection)
  await ensureImageMagickInitialized()
  return ImageMagick.read(sourceBytes, (image): Uint8Array => {
    const crop = selectionToPixelCrop(bbox, { width: image.width, height: image.height })
    image.crop(new MagickGeometry(crop.x, crop.y, crop.width, crop.height))
    image.resetPage()
    return image.write(MagickFormat.Png, (data) => data)
  })
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const parts = dataUrl.split(',');
  if (parts.length < 2) {
    throw new Error('Invalid data URL');
  }

  const match = parts[0].match(/:(.*?);/);
  if (!match || !match[1]) {
    throw new Error('Unable to determine MIME type from data URL');
  }

  return { mimeType: match[1], data: parts[1] };
}

function createImagePart(base64Data: string, mimeType = 'image/jpeg') {
  if (base64Data.startsWith('data:')) {
    const parsed = parseDataUrl(base64Data);
    return {
      inlineData: {
        mimeType: parsed.mimeType,
        data: parsed.data,
      },
    };
  }

  return {
    inlineData: {
      mimeType,
      data: base64Data,
    },
  };
}

async function callGeminiAPI(parts: any[], apiKey: string, model: string) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        candidateCount: 1,
        temperature: 0.4,
        imageConfig: {
          aspectRatio: '1:1',
        },
      },
    }),
  });

  const json = await response.json();

  if (!response.ok) {
    console.error('❌ Gemini API error:', json);
    const error = new Error(json.error?.message || `Gemini API error: ${response.status}`) as Error & {
      geminiResponse?: any;
      geminiSafety?: ReturnType<typeof extractGeminiItemSafety>;
      status?: number;
    };
    error.geminiResponse = json;
    error.geminiSafety = extractGeminiItemSafety(json);
    error.status = response.status;
    throw error;
  }

  return json;
}

function isMissingSafetyColumnError(error: any): boolean {
  const message = String(error?.message || '').toLowerCase();
  return error?.code === '42703' && message.includes('safety_');
}

function withoutSafetyColumns(payload: Record<string, any>): Record<string, any> {
  const {
    safety_status,
    safety_reason,
    safety_metadata,
    safety_checked_at,
    ...fallbackPayload
  } = payload;

  return fallbackPayload;
}

async function updateFashionItemWithOptionalSafetyColumns(
  supabaseClient: any,
  fashionItemId: string,
  payload: Record<string, any>
) {
  const { error } = await supabaseClient
    .from('fashion_items')
    .update(payload)
    .eq('id', fashionItemId)

  if (!error || !isMissingSafetyColumnError(error)) {
    return { error };
  }

  console.warn('⚠️ safety_* columns not present yet; retrying fashion_items update with JSON metadata only')
  return await supabaseClient
    .from('fashion_items')
    .update(withoutSafetyColumns(payload))
    .eq('id', fashionItemId)
}

async function persistBlockedItemSafety({
  supabaseClient,
  fashionItemId,
  originalImageUrl,
  safety,
  startTime,
  downloadMs,
  geminiMs,
}: {
  supabaseClient: any;
  fashionItemId?: string;
  originalImageUrl?: string;
  safety: ReturnType<typeof extractGeminiItemSafety>;
  startTime: number;
  downloadMs: number;
  geminiMs: number;
}) {
  if (!fashionItemId) {
    return;
  }

  const { error } = await updateFashionItemWithOptionalSafetyColumns(
    supabaseClient,
    fashionItemId,
    {
      safety_status: 'blocked',
      safety_reason: safety.reason,
      safety_metadata: safety.metadata,
      safety_checked_at: safety.metadata.checkedAt,
      flat_lay_processing_status: 'failed',
      flat_lay_metadata: {
        error_code: 'ITEM_SAFETY_BLOCKED',
        error_message: 'Item image failed pre-flight content safety check',
        original_image_url: originalImageUrl,
        failed_at: new Date().toISOString(),
        safety: {
          status: safety.status,
          reason: safety.reason,
          ...safety.metadata,
        },
        timings: {
          download_ms: downloadMs,
          gemini_ms: geminiMs,
          upload_ms: 0,
          total_ms: Date.now() - startTime,
        },
      },
      updated_at: new Date().toISOString()
    }
  )

  if (error) {
    throw error
  }
}

function blockedSafetyResponse({
  corsHeaders,
  fashionItemId,
  originalImageUrl,
  safety,
  startTime,
  downloadMs,
  geminiMs,
}: {
  corsHeaders: Record<string, string>;
  fashionItemId?: string;
  originalImageUrl?: string;
  safety: ReturnType<typeof extractGeminiItemSafety>;
  startTime: number;
  downloadMs: number;
  geminiMs: number;
}) {
  return new Response(
    JSON.stringify({
      success: false,
      error: "This item can't be tried on due to content guidelines.",
      errorCode: 'ITEM_SAFETY_BLOCKED',
      fashionItemId: fashionItemId ?? null,
      metadata: {
        safety_status: 'blocked',
        safety_reason: safety.reason,
        safety_checked_at: safety.metadata.checkedAt,
        safety: {
          status: safety.status,
          reason: safety.reason,
          ...safety.metadata,
        },
        originalImageUrl,
        timings: {
          download_ms: downloadMs,
          gemini_ms: geminiMs,
          upload_ms: 0,
          total_ms: Date.now() - startTime,
        },
      },
    }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 422 }
  )
}

function extractImageFromResponse(response: any): { dataUrl: string; mimeType: string } {
  const candidate = response.candidates?.[0];
  const imagePart = candidate?.content?.parts?.find((part: any) => part.inlineData);

  if (!imagePart?.inlineData) {
    throw new Error('Gemini response did not contain an image');
  }

  const { mimeType, data } = imagePart.inlineData;
  return {
    dataUrl: `data:${mimeType};base64,${data}`,
    mimeType,
  };
}

serve(async (req) => {
  // Get CORS headers based on request origin
  const origin = req.headers.get('origin')
  const corsHeaders = getCorsHeaders(origin)

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  let requestData: FlatLayConversionRequest | null = null
  let supabaseClient: any = null
  let startTime = 0
  let downloadMs = 0
  let geminiMs = 0
  let uploadMs = 0
  let selectedCropUrl: string | null = null

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!serviceRoleKey) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'SUPABASE_SERVICE_ROLE_KEY not configured'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Always use service role for storage uploads and persistence writes.
    supabaseClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Require authentication — reject unauthenticated requests
    const authHeader = req.headers.get('Authorization')

    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const authClient = createClient(
      supabaseUrl,
      anonKey,
      {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false },
      }
    )

    const { data: { user }, error: userError } = await authClient.auth.getUser()
    if (userError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication invalid or expired' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const finalUserId = user.id
    console.log('✅ Authenticated user:', finalUserId)

    // Parse request body
    requestData = await req.json()

    // Validate required fields
    if (!requestData.originalImageUrl) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required field: originalImageUrl'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }
    if (requestData.selection) {
      try {
        validateSelection(requestData.selection)
      } catch (selectionError) {
        return new Response(
          JSON.stringify({
            success: false,
            error: selectionError instanceof Error ? selectionError.message : 'Selected region is invalid',
            errorCode: 'INVALID_SELECTION',
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
        )
      }
    }

    console.log('🎨 Starting flat lay conversion for fashion item:', requestData.fashionItemId)
    startTime = Date.now()

    // Step 1: Update processing status to 'processing'
    if (requestData.fashionItemId) {
      console.log('📊 Updating processing status to processing...')
      await supabaseClient
        .from('fashion_items')
        .update({
          flat_lay_processing_status: 'processing',
          updated_at: new Date().toISOString()
        })
        .eq('id', requestData.fashionItemId)
    }

    // Step 2: Process with Google Gemini 2.5 Flash for flat lay conversion
    console.log('🎯 Processing with Google Gemini 2.5 Flash for flat lay conversion...')

    const geminiApiKey = Deno.env.get('GEMINI_API_KEY') || Deno.env.get('EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY')
    if (!geminiApiKey) {
      throw new Error('GEMINI_API_KEY not configured')
    }

    const model = 'gemini-2.5-flash-image'

    const downloadStartedAt = Date.now()
    const originalSourceBytes = await urlToBytes(requestData.originalImageUrl)
    let selectedSourceBytes = originalSourceBytes
    if (requestData.selection) {
      selectedSourceBytes = await cropSelectedRegion(originalSourceBytes, requestData.selection)
      const selectionFileName = `selections/${finalUserId}/selection-${requestData.fashionItemId ?? 'preview'}-${Date.now()}.png`
      const { data: selectionUpload, error: selectionUploadError } = await supabaseClient.storage
        .from('flat-lay-items')
        .upload(selectionFileName, selectedSourceBytes, {
          contentType: 'image/png',
          cacheControl: '3600',
          upsert: false
        })
      if (selectionUploadError) {
        throw new Error(`Selected crop upload failed: ${selectionUploadError.message}`)
      }
      const { data: selectionUrlData } = supabaseClient.storage
        .from('flat-lay-items')
        .getPublicUrl(selectionUpload.path)
      selectedCropUrl = selectionUrlData.publicUrl
    }
    const sourceBase64 = bytesToBase64(selectedSourceBytes)
    downloadMs = Date.now() - downloadStartedAt
    const sourceImagePart = createImagePart(sourceBase64, requestData.selection ? 'image/png' : 'image/jpeg')

    const isOutfitSet = requestData.itemKind === 'outfit_set'
    const isCustomOutfit = requestData.selection?.composition === 'custom_outfit'
    // Single pieces: name the garment so a photo with several pieces of
    // clothing (a top worn with jeans) keeps the right one.
    const garmentTarget = isOutfitSet ? null : await loadGarmentTarget(
      supabaseClient,
      requestData?.fashionItemId,
      requestData?.selection?.label,
    )
    const subjectName = isCustomOutfit
      ? 'selected outfit'
      : isOutfitSet ? 'coordinated clothing set' : (garmentTarget?.noun || 'garment')
    const targetInstruction = buildGarmentTargetInstruction(garmentTarget)
    const setInstruction = isOutfitSet
      ? `- Preserve every ${isCustomOutfit ? 'selected clothing piece' : 'coordinated piece'} together in one flat lay; do not remove, merge, or replace any selected piece\n`
      : ''
    const flatLayPrompt = `You are an expert fashion product photographer. Transform this ${subjectName} photo into a clean studio flat lay for virtual try-on.

REQUIREMENTS:
- Preserve the ${subjectName}'s exact design, colors, textures, logos, and proportions
${setInstruction}${targetInstruction}- Preserve the source as ${isOutfitSet ? 'one complete outfit set input' : 'one garment input'} for virtual try-on
- Remove all models, mannequins, hangers, backgrounds, shadows, props, and extra objects
- Output MUST be a square (1:1) canvas with a bright white (#ffffff) background
- Keep the ${subjectName} fully visible, centered, and not cropped on any edge
- Maintain natural geometry; do not warp or stretch the item
- Keep consistent soft studio lighting and realistic fabric details
- Return only the final edited image with no text or overlays`

    const geminiStartedAt = Date.now()
    const geminiResponse = await callGeminiAPI([sourceImagePart, { text: flatLayPrompt }], geminiApiKey, model)
    geminiMs = Date.now() - geminiStartedAt
    console.log('✅ Gemini response received for flat lay conversion')

    const itemSafety = extractGeminiItemSafety(geminiResponse)
    if (itemSafety.status === 'blocked') {
      console.warn('⚠️ Flat lay conversion blocked by Gemini safety signal:', itemSafety)
      await persistBlockedItemSafety({
        supabaseClient,
        fashionItemId: requestData.fashionItemId,
        originalImageUrl: requestData.originalImageUrl,
        safety: itemSafety,
        startTime,
        downloadMs,
        geminiMs,
      })

      return blockedSafetyResponse({
        corsHeaders,
        fashionItemId: requestData.fashionItemId,
        originalImageUrl: requestData.originalImageUrl,
        safety: itemSafety,
        startTime,
        downloadMs,
        geminiMs,
      })
    }

    const { dataUrl: flatLayDataUrl, mimeType } = extractImageFromResponse(geminiResponse)

    // Step 3: Upload flat lay image to Supabase storage
    console.log('📤 Uploading flat lay image to Supabase storage...')

    try {
      const uploadStartedAt = Date.now()
      const parsed = parseDataUrl(flatLayDataUrl)
      const binary = Uint8Array.from(atob(parsed.data), (c) => c.charCodeAt(0))

      // Generate unique filename for flat lay
      const fileName = `flat-lay-${requestData.fashionItemId ?? 'preview'}-${Date.now()}.png`

      // Upload to flat-lay-items bucket
      const { data: uploadData, error: uploadError } = await supabaseClient.storage
        .from('flat-lay-items')
        .upload(fileName, binary, {
          contentType: mimeType || 'image/png',
          cacheControl: '3600',
          upsert: false
        })

      if (uploadError) {
        console.error('❌ Upload error:', uploadError)
        throw new Error(`Flat lay upload failed: ${uploadError.message}`)
      }

      // Get public URL for uploaded flat lay
      const { data: urlData } = supabaseClient.storage
        .from('flat-lay-items')
        .getPublicUrl(uploadData.path)

      const finalFlatLayUrl = urlData.publicUrl
      uploadMs = Date.now() - uploadStartedAt
      console.log('✅ Flat lay image uploaded successfully:', finalFlatLayUrl)

      // Step 5: Update database with successful conversion
      const processingTime = Date.now() - startTime
      const timingMetrics = {
        download_ms: downloadMs,
        gemini_ms: geminiMs,
        upload_ms: uploadMs,
        total_ms: processingTime,
      }

      if (requestData.fashionItemId) {
        const { error: updateError } = await updateFashionItemWithOptionalSafetyColumns(
          supabaseClient,
          requestData.fashionItemId,
          {
            flat_lay_url: finalFlatLayUrl,
            flat_lay_processing_status: 'completed',
            flat_lay_metadata: {
              model: model,
              prompt_used: flatLayPrompt,
              processing_time_ms: processingTime,
              original_image_url: requestData.originalImageUrl,
              selected_crop_url: selectedCropUrl,
              item_kind: requestData.itemKind || 'piece',
              members: requestData.members || null,
              selection: requestData.selection || null,
              completed_at: new Date().toISOString(),
              timings: timingMetrics,
              safety: {
                status: itemSafety.status,
                reason: itemSafety.reason,
                ...itemSafety.metadata,
              },
            },
            safety_status: 'allowed',
            safety_reason: null,
            safety_metadata: itemSafety.metadata,
            safety_checked_at: itemSafety.metadata.checkedAt,
            updated_at: new Date().toISOString()
          }
        )

        if (updateError) {
          console.error('❌ Database update error:', updateError)
          throw new Error(`Database update failed: ${updateError.message}`)
        }
      }

      console.log('✅ Flat lay conversion completed successfully:', requestData.fashionItemId)

      // Step 6: Return success response
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Flat lay conversion completed successfully',
          fashionItemId: requestData.fashionItemId ?? null,
          results: {
            flatLayUrl: finalFlatLayUrl,
            originalImageUrl: requestData.originalImageUrl,
            selectedCropUrl,
            processingTime: processingTime
          },
          metadata: {
            processingTime: new Date().toISOString(),
            model,
            prompt: flatLayPrompt,
            item_kind: requestData.itemKind || 'piece',
            members: requestData.members || null,
            selection: requestData.selection || null,
            selected_crop_url: selectedCropUrl,
            timings: timingMetrics,
            safety_status: itemSafety.status,
            safety_reason: itemSafety.reason,
            safety_checked_at: itemSafety.metadata.checkedAt,
            safety: {
              status: itemSafety.status,
              reason: itemSafety.reason,
              ...itemSafety.metadata,
            },
          },
          executionId: `flat_lay_${requestData.fashionItemId ?? 'preview'}_${Date.now()}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )

    } catch (storageError) {
      console.error('❌ Storage/Database error:', storageError)

      // Update database with failure
      if (requestData.fashionItemId) {
        await supabaseClient
          .from('fashion_items')
          .update({
            flat_lay_processing_status: 'failed',
            flat_lay_metadata: {
              error_message: `Storage error: ${storageError.message}`,
              failed_at: new Date().toISOString(),
              generated_model: model,
              generated_but_upload_failed: true,
              selected_crop_url: selectedCropUrl,
              selection: requestData.selection || null,
              timings: {
                download_ms: downloadMs,
                gemini_ms: geminiMs,
                upload_ms: uploadMs,
                total_ms: Date.now() - startTime,
              },
            },
            updated_at: new Date().toISOString()
          })
          .eq('id', requestData.fashionItemId)
      }

      return new Response(
        JSON.stringify({
          success: false,
          error: `Storage error: ${storageError.message}`,
          metadata: {
            timings: {
              download_ms: downloadMs,
              gemini_ms: geminiMs,
              upload_ms: uploadMs,
              total_ms: Date.now() - startTime,
            },
          },
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

  } catch (error) {
    console.error('❌ Flat lay conversion error:', error)
    console.error('❌ Error stack:', error.stack)

    const geminiSafety = (error as any)?.geminiSafety
    if (geminiSafety?.status === 'blocked') {
      try {
        await persistBlockedItemSafety({
          supabaseClient,
          fashionItemId: requestData?.fashionItemId,
          originalImageUrl: requestData?.originalImageUrl,
          safety: geminiSafety,
          startTime,
          downloadMs,
          geminiMs,
        })
      } catch (updateError) {
        console.error('⚠️ Failed to persist blocked item safety after Gemini error:', updateError)
      }

      return blockedSafetyResponse({
        corsHeaders,
        fashionItemId: requestData?.fashionItemId,
        originalImageUrl: requestData?.originalImageUrl,
        safety: geminiSafety,
        startTime,
        downloadMs,
        geminiMs,
      })
    }

    if (supabaseClient && requestData?.fashionItemId) {
      try {
        await supabaseClient
          .from('fashion_items')
          .update({
            flat_lay_processing_status: 'failed',
            flat_lay_metadata: {
              error_message: error.message || 'Unknown error',
              failed_at: new Date().toISOString(),
              original_image_url: requestData.originalImageUrl,
              selected_crop_url: selectedCropUrl,
              selection: requestData.selection || null,
              timings: {
                download_ms: downloadMs,
                gemini_ms: geminiMs,
                upload_ms: uploadMs,
                total_ms: Date.now() - startTime,
              },
            },
            updated_at: new Date().toISOString()
          })
          .eq('id', requestData.fashionItemId)
      } catch (updateError) {
        console.error('⚠️ Failed to update flat lay status after error:', updateError)
      }
    }

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || 'Unknown error occurred'
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})
