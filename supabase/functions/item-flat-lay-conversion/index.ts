import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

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
}

async function urlToBase64(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download source image: ${response.status} ${response.statusText}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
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
    throw new Error(json.error?.message || `Gemini API error: ${response.status}`);
  }

  return json;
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
    const sourceBase64 = await urlToBase64(requestData.originalImageUrl)
    downloadMs = Date.now() - downloadStartedAt
    const sourceImagePart = createImagePart(sourceBase64)

    const flatLayPrompt = `You are an expert fashion product photographer. Transform this garment photo into a clean studio flat lay for virtual try-on.

REQUIREMENTS:
- Preserve the garment's exact design, colors, textures, logos, and proportions
- Remove all models, mannequins, hangers, backgrounds, shadows, props, and extra objects
- Output MUST be a square (1:1) canvas with a bright white (#ffffff) background
- Keep the garment fully visible, centered, and not cropped on any edge
- Maintain natural garment geometry; do not warp or stretch the item
- Keep consistent soft studio lighting and realistic fabric details
- Return only the final edited image with no text or overlays`

    const geminiStartedAt = Date.now()
    const geminiResponse = await callGeminiAPI([sourceImagePart, { text: flatLayPrompt }], geminiApiKey, model)
    geminiMs = Date.now() - geminiStartedAt
    console.log('✅ Gemini response received for flat lay conversion')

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
        const { error: updateError } = await supabaseClient
          .from('fashion_items')
          .update({
            flat_lay_url: finalFlatLayUrl,
            flat_lay_processing_status: 'completed',
            flat_lay_metadata: {
              model: model,
              prompt_used: flatLayPrompt,
              processing_time_ms: processingTime,
              original_image_url: requestData.originalImageUrl,
              completed_at: new Date().toISOString(),
              timings: timingMetrics,
            },
            updated_at: new Date().toISOString()
          })
          .eq('id', requestData.fashionItemId)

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
            processingTime: processingTime
          },
          metadata: {
            processingTime: new Date().toISOString(),
            model,
            prompt: flatLayPrompt,
            timings: timingMetrics,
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
