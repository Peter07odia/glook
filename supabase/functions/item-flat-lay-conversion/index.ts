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
  fashionItemId: string;
  originalImageUrl: string;
  userId?: string; // Optional for anonymous requests
}

interface FalAiResponse {
  images?: Array<{ url: string }>;
  image?: { url: string } | string;
  output?: { url: string } | string;
  seed?: number;
  inference_steps?: number;
  guidance_scale?: number;
}

serve(async (req) => {
  // Get CORS headers based on request origin
  const origin = req.headers.get('origin')
  const corsHeaders = getCorsHeaders(origin)

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Handle both authenticated and anonymous users (same pattern as avatar/try-on)
    const authHeader = req.headers.get('Authorization')
    let supabaseClient
    let finalUserId
    let isAnonymous = false

    if (authHeader && authHeader !== 'Bearer null' && authHeader !== 'Bearer undefined') {
      // Authenticated user - use normal client
      console.log('🔐 Authenticated request detected')
      supabaseClient = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        {
          global: {
            headers: { Authorization: authHeader },
          },
        }
      )

      // Get user info from JWT
      const { data: { user }, error: userError } = await supabaseClient.auth.getUser()
      if (userError || !user) {
        console.log('⚠️ Auth header invalid, falling back to anonymous mode')
        isAnonymous = true
      } else {
        finalUserId = user.id
        console.log('✅ Authenticated user:', finalUserId)
      }
    } else {
      // Anonymous user - use service role client for database operations
      console.log('👤 Anonymous request detected')
      isAnonymous = true
    }

    // For anonymous users (or failed auth), use service role client
    if (isAnonymous) {
      console.log('🔧 Using service role for anonymous user')
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
      if (!serviceRoleKey) {
        return new Response(
          JSON.stringify({
            success: false,
            error: 'SUPABASE_SERVICE_ROLE_KEY not configured'
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
        )
      }
      supabaseClient = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        serviceRoleKey,
        {
          auth: {
            autoRefreshToken: false,
            persistSession: false
          }
        }
      )
    }

    // Parse request body
    const requestData: FlatLayConversionRequest = await req.json()

    // Validate required fields
    if (!requestData.fashionItemId || !requestData.originalImageUrl) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required fields: fashionItemId, originalImageUrl'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    console.log('🎨 Starting flat lay conversion for fashion item:', requestData.fashionItemId)
    const startTime = Date.now()

    // Step 1: Update processing status to 'processing'
    console.log('📊 Updating processing status to processing...')
    await supabaseClient
      .from('fashion_items')
      .update({
        flat_lay_processing_status: 'processing',
        updated_at: new Date().toISOString()
      })
      .eq('id', requestData.fashionItemId)

    // Step 2: Process with fal.ai nano-banana/edit API
    console.log('🎯 Processing with fal.ai nano-banana for flat lay conversion...')

    const falApiKey = Deno.env.get('FAL_API_KEY')
    if (!falApiKey) {
      throw new Error('FAL_API_KEY not configured')
    }

    // Flat lay conversion prompt - optimized for virtual try-on
    const flatLayPrompt = "turn the item into a flat lay item, i want to use it for try on the item must look exactly thesame, and on a white background"

    const falResponse = await fetch('https://fal.run/fal-ai/nano-banana/edit', {
      method: 'POST',
      headers: {
        'Authorization': `Key ${falApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        image_urls: [requestData.originalImageUrl], // Single image for flat lay conversion
        prompt: flatLayPrompt,
        num_images: 1,
        output_format: 'png',
        guidance_scale: 7.5,
        inference_steps: 50,
        seed: 42
      })
    })

    if (!falResponse.ok) {
      const errorText = await falResponse.text()
      console.error('❌ fal.ai API error:', errorText)

      // Update database with failure
      await supabaseClient
        .from('fashion_items')
        .update({
          flat_lay_processing_status: 'failed',
          flat_lay_metadata: {
            error_message: `fal.ai error: ${errorText}`,
            failed_at: new Date().toISOString(),
            original_image_url: requestData.originalImageUrl
          },
          updated_at: new Date().toISOString()
        })
        .eq('id', requestData.fashionItemId)

      return new Response(
        JSON.stringify({
          success: false,
          error: `fal.ai API error: ${errorText}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    const falData: FalAiResponse = await falResponse.json()
    console.log('✅ fal.ai response received for flat lay conversion')

    // Step 3: Extract flat lay image URL from response
    let flatLayImageUrl: string | null = null

    if (falData.images && falData.images.length > 0) {
      // Standard format with images array
      flatLayImageUrl = falData.images[0].url || (falData.images[0] as string)
    } else if (falData.image) {
      // Single image format
      flatLayImageUrl = typeof falData.image === 'string' ? falData.image : falData.image.url
    } else if (falData.output) {
      // Output format
      flatLayImageUrl = typeof falData.output === 'string' ? falData.output : falData.output.url
    } else {
      console.error('❌ No images found in fal.ai response:', falData)

      // Update database with failure
      await supabaseClient
        .from('fashion_items')
        .update({
          flat_lay_processing_status: 'failed',
          flat_lay_metadata: {
            error_message: 'No images found in fal.ai response',
            failed_at: new Date().toISOString(),
            fal_response: falData
          },
          updated_at: new Date().toISOString()
        })
        .eq('id', requestData.fashionItemId)

      return new Response(
        JSON.stringify({
          success: false,
          error: 'No images found in fal.ai response'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Step 4: Upload flat lay image to Supabase storage
    console.log('📤 Uploading flat lay image to Supabase storage...')

    try {
      // Download the flat lay image
      const imageResponse = await fetch(flatLayImageUrl)
      if (!imageResponse.ok) {
        throw new Error(`Failed to download flat lay image: ${imageResponse.statusText}`)
      }

      const imageBuffer = await imageResponse.arrayBuffer()
      const uint8Array = new Uint8Array(imageBuffer)

      // Generate unique filename for flat lay
      const fileName = `flat-lay-${requestData.fashionItemId}-${Date.now()}.png`

      // Upload to flat-lay-items bucket
      const { data: uploadData, error: uploadError } = await supabaseClient.storage
        .from('flat-lay-items')
        .upload(fileName, uint8Array, {
          contentType: 'image/png',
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
      console.log('✅ Flat lay image uploaded successfully:', finalFlatLayUrl)

      // Step 5: Update database with successful conversion
      const processingTime = Date.now() - startTime

      const { error: updateError } = await supabaseClient
        .from('fashion_items')
        .update({
          flat_lay_url: finalFlatLayUrl,
          flat_lay_processing_status: 'completed',
          flat_lay_metadata: {
            model: 'fal-ai/nano-banana/edit',
            prompt_used: flatLayPrompt,
            seed: falData.seed || 42,
            inference_steps: falData.inference_steps || 50,
            guidance_scale: falData.guidance_scale || 7.5,
            processing_time_ms: processingTime,
            original_image_url: requestData.originalImageUrl,
            completed_at: new Date().toISOString()
          },
          updated_at: new Date().toISOString()
        })
        .eq('id', requestData.fashionItemId)

      if (updateError) {
        console.error('❌ Database update error:', updateError)
        throw new Error(`Database update failed: ${updateError.message}`)
      }

      console.log('✅ Flat lay conversion completed successfully:', requestData.fashionItemId)

      // Step 6: Return success response
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Flat lay conversion completed successfully',
          fashionItemId: requestData.fashionItemId,
          results: {
            flatLayUrl: finalFlatLayUrl,
            originalImageUrl: requestData.originalImageUrl,
            processingTime: processingTime
          },
          metadata: {
            processingTime: new Date().toISOString(),
            model: 'fal-ai/nano-banana/edit',
            prompt: flatLayPrompt
          },
          executionId: `flat_lay_${requestData.fashionItemId}_${Date.now()}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )

    } catch (storageError) {
      console.error('❌ Storage/Database error:', storageError)

      // Update database with failure
      await supabaseClient
        .from('fashion_items')
        .update({
          flat_lay_processing_status: 'failed',
          flat_lay_metadata: {
            error_message: `Storage error: ${storageError.message}`,
            failed_at: new Date().toISOString(),
            flat_lay_image_url: flatLayImageUrl // Store the fal.ai URL for debugging
          },
          updated_at: new Date().toISOString()
        })
        .eq('id', requestData.fashionItemId)

      return new Response(
        JSON.stringify({
          success: false,
          error: `Storage error: ${storageError.message}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

  } catch (error) {
    console.error('❌ Flat lay conversion error:', error)
    console.error('❌ Error stack:', error.stack)

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || 'Unknown error occurred',
        details: error.stack || 'No stack trace available'
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})