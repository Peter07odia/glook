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

interface AvatarCreationRequest {
  userId: string;
  imageData: string; // base64 with data URL prefix
  gender?: 'male' | 'female'; // Gender for avatar creation prompt
  processingSettings?: {
    qualityLevel?: 'high' | 'medium' | 'low';
    outputFormat?: 'png' | 'jpeg';
  };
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
    // Handle both authenticated and anonymous users (same pattern as virtual-tryon-direct)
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
      if (!finalUserId) {
        finalUserId = 'anonymous-user-' + Date.now()
      }
      console.log('✅ Service role client created for user:', finalUserId)
    }

    // Parse request body
    const requestData: AvatarCreationRequest = await req.json()

    // Use authenticated user ID or provided user ID for anonymous requests
    if (!isAnonymous) {
      requestData.userId = finalUserId
    }

    // Validate required fields
    if (!requestData.userId || !requestData.imageData) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required fields: userId, imageData'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    console.log('🎨 Starting avatar creation for user:', requestData.userId, isAnonymous ? '(anonymous)' : '(authenticated)')
    console.log('👤 Gender selected:', requestData.gender || 'NOT PROVIDED - defaulting to female')
    const startTime = Date.now()

    // Step 1: Upload image to Supabase Storage
    console.log('📤 Uploading original image to storage...')

    // Extract base64 data from data URL
    const base64Data = requestData.imageData.replace(/^data:image\/[a-z]+;base64,/, '')
    const imageBuffer = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0))

    const fileName = `avatar-original-${requestData.userId}-${Date.now()}.png`
    const { data: uploadData, error: uploadError } = await supabaseClient.storage
      .from('avatars')
      .upload(fileName, imageBuffer, {
        contentType: 'image/png'
      })

    if (uploadError) {
      console.error('❌ Upload error:', uploadError)
      return new Response(
        JSON.stringify({
          success: false,
          error: `Image upload failed: ${uploadError.message}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Get public URL for uploaded image
    const { data: urlData } = supabaseClient.storage
      .from('avatars')
      .getPublicUrl(uploadData.path)

    const originalImageUrl = urlData.publicUrl
    console.log('✅ Image uploaded successfully:', originalImageUrl)

    // Step 2: Process with fal.ai nano-banana using single-step processing
    // Note: We'll create database record only after successful processing
    console.log('🎨 Processing with fal.ai nano-banana...')

    const falApiKey = Deno.env.get('FAL_API_KEY')
    if (!falApiKey) {
      throw new Error('FAL_API_KEY not configured')
    }

    // Gender-specific avatar creation prompts
    const malePrompt = "Transform this image into a male try-on avatar. Keep the same face, body shape, and hair, but replace the clothing with a plain fitted t-shirt and gym shorts. Use a neutral background suitable for digital outfit overlays. Make sure the shirt is untucked"

    const femalePrompt = "Transform this image into a female try-on avatar. Keep the same face, body shape, and hair, but replace the clothing with a fitted neutral dress or slim top and short skirt. Background should be simple and consistent for virtual try-on"

    // Select prompt based on gender (default to female if not specified)
    const avatarPrompt = requestData.gender === 'male' ? malePrompt : femalePrompt
    console.log('🎯 Using prompt for gender:', requestData.gender || 'female (default)')
    console.log('📝 Prompt:', avatarPrompt.substring(0, 100) + '...')

    const falResponse = await fetch('https://fal.run/fal-ai/nano-banana/edit', {
      method: 'POST',
      headers: {
        'Authorization': `Key ${falApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        image_urls: [originalImageUrl], // Use array format like virtual try-on
        prompt: avatarPrompt,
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
        .from('user_avatars')
        .update({
          processing_status: 'failed',
          error_message: `fal.ai error: ${errorText}`,
          updated_at: new Date().toISOString()
        })
        .eq('id', avatarId)

      return new Response(
        JSON.stringify({
          success: false,
          error: `fal.ai API error: ${errorText}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    const falData: FalAiResponse = await falResponse.json()
    console.log('✅ fal.ai response received')

    // Step 4: Extract avatar URL from response (same logic as virtual-tryon-direct)
    let avatarImageUrl: string | null = null

    if (falData.images && falData.images.length > 0) {
      // Standard format with images array
      avatarImageUrl = falData.images[0].url || (falData.images[0] as string)
    } else if (falData.image) {
      // Single image format
      avatarImageUrl = typeof falData.image === 'string' ? falData.image : falData.image.url
    } else if (falData.output) {
      // Output format
      avatarImageUrl = typeof falData.output === 'string' ? falData.output : falData.output.url
    } else {
      console.error('❌ No images found in fal.ai response:', falData)

      // Update database with failure
      await supabaseClient
        .from('user_avatars')
        .update({
          processing_status: 'failed',
          error_message: 'No images found in fal.ai response',
          updated_at: new Date().toISOString()
        })
        .eq('id', avatarId)

      return new Response(
        JSON.stringify({
          success: false,
          error: 'No images found in fal.ai response'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Step 5: Create complete database record with all results
    console.log('💾 Creating complete avatar record in database...')

    const processingTime = Date.now() - startTime

    // Generate UUID for avatar record
    const generateUUID = () => {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    };

    const avatarId = generateUUID()

    const { data: createdRecord, error: insertError } = await supabaseClient
      .from('user_avatars')
      .insert({
        id: avatarId,
        user_id: requestData.userId,
        avatar_url: avatarImageUrl, // Required field
        original_image_url: originalImageUrl,
        background_removed_url: avatarImageUrl, // Same as avatar_url for single-step processing
        avatar_generated_url: avatarImageUrl, // Same as avatar_url for single-step processing
        processing_status: 'completed',
        avatar_type: 'ai_generated',
        is_primary: false, // Default value
        quality_score: 85, // Base quality score
        enhancement_metadata: {
          model: 'fal-ai/nano-banana/edit',
          prompt_used: avatarPrompt,
          seed: falData.seed || 42,
          inference_steps: falData.inference_steps || 50,
          guidance_scale: falData.guidance_scale || 7.5,
          processing_time_ms: processingTime,
          single_step_processing: true
        },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select()
      .single()

    if (insertError) {
      console.error('❌ Database insert error:', insertError)
      return new Response(
        JSON.stringify({
          success: false,
          error: `Database error: ${insertError.message}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    console.log('✅ Avatar creation completed successfully:', avatarId)

    // Step 6: Return success response
    return new Response(
      JSON.stringify({
        success: true,
        message: 'Avatar creation completed successfully',
        avatarId: avatarId,
        results: {
          avatarUrl: avatarImageUrl,
          originalImageUrl: originalImageUrl,
          qualityScore: 85,
          processingTime: processingTime
        },
        metadata: {
          processingTime: new Date().toISOString(),
          singleStepProcessing: true,
          model: 'fal-ai/nano-banana/edit'
        },
        executionId: `avatar_direct_${requestData.userId}_${Date.now()}`
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('❌ Avatar creation error:', error)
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