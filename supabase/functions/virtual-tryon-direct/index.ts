import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { consumeTryOnCredit, refundTryOnCredit, TryOnCreditReservation } from '../_shared/subscription.ts'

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

interface VirtualTryOnRequest {
  userId: string;
  avatarId: string;
  avatarUrl?: string;
  clothingItems: Array<{
    id: string;
    imageUrl: string;
    name: string;
    category: string;
  }>;
  tryonSettings?: {
    qualityLevel?: 'high' | 'medium' | 'low';
    outputFormat?: 'image' | 'video' | 'both';
  };
  tryOnRecordId?: string;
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
  // 🧪 Test-mode override: set ALLOW_UNLIMITED_TRYONS=true in function secrets to bypass rate limits
  const allowUnlimitedTryOns = (Deno.env.get('ALLOW_UNLIMITED_TRYONS') || '').toLowerCase() === 'true'

  // Get CORS headers based on request origin
  const origin = req.headers.get('origin')
  const corsHeaders = getCorsHeaders(origin)

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  let supabaseClient: any = null
  let finalUserId: string | null = null
  let creditReservation: TryOnCreditReservation | null = null

  try {
    const authHeader = req.headers.get('Authorization')

    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Authentication required to perform try-ons'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Supabase configuration missing'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    const authClient = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        global: {
          headers: { Authorization: authHeader },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )

    const { data: { user }, error: userError } = await authClient.auth.getUser()
    if (userError || !user) {
      console.log('⚠️ Invalid or expired auth token:', userError?.message)
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Authentication invalid or expired'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    finalUserId = user.id
    console.log('✅ Authenticated user:', finalUserId)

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
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Parse request body
    const requestData: VirtualTryOnRequest = await req.json()
    requestData.userId = finalUserId

    // Validate required fields
    if (!requestData.userId || !requestData.clothingItems || requestData.clothingItems.length === 0) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required fields: userId, clothingItems'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    console.log('🚀 Starting virtual try-on for user:', requestData.userId)
    console.log('📋 Request details:', {
      userId: requestData.userId,
      avatarId: requestData.avatarId,
      hasAvatarUrl: !!requestData.avatarUrl,
      clothingItemsCount: requestData.clothingItems?.length || 0
    })

    // Step 1: Get avatar URL if not provided
    let avatarUrl = requestData.avatarUrl;
    if (!avatarUrl && requestData.avatarId) {
      console.log('🔍 Fetching avatar from database:', requestData.avatarId)

      const { data: avatarData, error: avatarError } = await supabaseClient
        .from('user_avatars')
        .select('avatar_url, original_image_url')
        .eq('id', requestData.avatarId)
        .single()

      if (avatarError || !avatarData) {
        return new Response(
          JSON.stringify({
            success: false,
            error: `Avatar not found: ${avatarError?.message || 'Unknown error'}`
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
        )
      }

      avatarUrl = avatarData.avatar_url || avatarData.original_image_url
    }

    if (!avatarUrl) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'No avatar URL available'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    // Step 2: Enhance clothing items with flat lay URLs when available
    console.log('🔍 Checking for flat lay images for clothing items...')
    const enhancedClothingItems = await Promise.all(
      requestData.clothingItems.slice(0, 3).map(async (item) => {
        try {
          // Query database for flat lay URL if item has an ID
          if (item.id) {
            const { data: fashionItem, error } = await supabaseClient
              .from('fashion_items')
              .select('flat_lay_url, flat_lay_processing_status')
              .eq('id', item.id)
              .single()

            if (!error && fashionItem?.flat_lay_url && fashionItem.flat_lay_processing_status === 'completed') {
              console.log(`✅ Using flat lay image for item ${item.id}:`, fashionItem.flat_lay_url)
              return {
                ...item,
                imageUrl: fashionItem.flat_lay_url,
                usingFlatLay: true
              }
            } else {
              console.log(`🔄 No flat lay available for item ${item.id}, using original:`, item.imageUrl)
            }
          }

          return {
            ...item,
            usingFlatLay: false
          }
        } catch (error) {
          console.warn(`⚠️ Error fetching flat lay for item ${item.id}:`, error.message)
          return {
            ...item,
            usingFlatLay: false
          }
        }
      })
    )

    // Step 3: Prepare fal.ai request - using enhanced clothing items
    const clothingImages = enhancedClothingItems
      .map(item => item.imageUrl)
      .filter(Boolean)

    console.log('🎨 Enhanced clothing items for try-on:', enhancedClothingItems.map(item => ({
      id: item.id,
      name: item.name,
      usingFlatLay: item.usingFlatLay,
      imageUrl: item.imageUrl?.substring(0, 50) + '...'
    })))

    // FIXED: Put avatar image LAST to preserve its aspect ratio (nano-banana uses last image's dimensions)
    // Clothing images first, then avatar image to maintain full-body proportions
    const imageUrls = [...clothingImages, avatarUrl].filter(Boolean)

    // Use exact prompt from n8n workflow
    const prompt = "make a photo of the model trying on those items, Ensure the model's face and features remain completely unchanged."

    console.log('🎨 Calling fal.ai with:', {
      imageUrlsCount: imageUrls.length,
      prompt: prompt.substring(0, 50) + '...',
      avatarUrl: avatarUrl?.substring(0, 50) + '...'
    })

    if (allowUnlimitedTryOns) {
      console.log('🧪 ALLOW_UNLIMITED_TRYONS enabled — skipping credit reservation')
    } else {
      try {
        creditReservation = await consumeTryOnCredit(supabaseClient, finalUserId)
        console.log('✅ Reserved try-on credit for user:', finalUserId, 'remaining credits:', creditReservation.remainingCredits)
      } catch (creditError) {
        const errorMessage = creditError instanceof Error ? creditError.message : 'TRYON_CREDIT_ERROR'
        console.warn('⚠️ Failed to reserve try-on credit:', errorMessage)

        let status = 500
        let userFacingMessage = 'Unable to reserve try-on credit. Please try again later.'

        if (errorMessage === 'TRYON_LIMIT_EXCEEDED') {
          status = 402
          userFacingMessage = 'You have reached your monthly try-on limit. Upgrade to unlock more credits.'
        } else if (errorMessage === 'TRYON_HOURLY_RATE_LIMIT') {
          status = 429
          userFacingMessage = 'You are moving too fast. Please wait a bit before starting another try-on.'
        } else if (errorMessage === 'TRYON_DAILY_RATE_LIMIT') {
          status = 429
          userFacingMessage = 'You have reached today\'s try-on limit. Come back tomorrow or upgrade your plan.'
        }

        return new Response(
          JSON.stringify({
            success: false,
            error: userFacingMessage,
            code: errorMessage
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status }
        )
      }
    }

    // Step 4: Call fal.ai nano-banana/edit API - exactly matching n8n parameters
    const falApiKey = Deno.env.get('FAL_API_KEY')
    if (!falApiKey) {
      throw new Error('FAL_API_KEY not configured')
    }

    const falResponse = await fetch('https://fal.run/fal-ai/nano-banana/edit', {
      method: 'POST',
      headers: {
        'Authorization': `Key ${falApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        image_urls: imageUrls,
        prompt: prompt,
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
      if (creditReservation) {
        await refundTryOnCredit(supabaseClient, creditReservation)
        creditReservation = null
      }
      return new Response(
        JSON.stringify({
          success: false,
          error: `fal.ai API error: ${errorText}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    const falData: FalAiResponse = await falResponse.json()
    console.log('✅ fal.ai response received:', JSON.stringify(falData, null, 2))

    // Step 5: Extract image URL from response - exactly matching n8n logic
    let tryonImageUrl: string | null = null

    if (falData.images && falData.images.length > 0) {
      // Standard format with images array
      tryonImageUrl = falData.images[0].url || (falData.images[0] as string)
    } else if (falData.image) {
      // Single image format
      tryonImageUrl = typeof falData.image === 'string' ? falData.image : falData.image.url
    } else if (falData.output) {
      // Output format
      tryonImageUrl = typeof falData.output === 'string' ? falData.output : falData.output.url
    } else {
      console.error('❌ No images found in fal.ai response:', falData)
      if (creditReservation) {
        await refundTryOnCredit(supabaseClient, creditReservation)
        creditReservation = null
      }
      return new Response(
        JSON.stringify({
          success: false,
          error: 'No images found in fal.ai response'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Step 6: Save result to database
    // Generate UUID if no tryOnRecordId provided
    const generateUUID = () => {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    };

    const tryOnResult = {
      id: requestData.tryOnRecordId || generateUUID(),
      user_id: requestData.userId,
      avatar_id: requestData.avatarId,
      clothing_item_data: {
        items: requestData.clothingItems,
        categories: requestData.clothingItems.map(item => item.category),
        totalItems: requestData.clothingItems.length,
        processingSettings: {
          outputFormat: requestData.tryonSettings?.outputFormat || 'image',
          qualityLevel: requestData.tryonSettings?.qualityLevel || 'high'
        }
      },
      result_image_url: tryonImageUrl,
      processing_status: 'completed',
      quality_score: 85, // Base score as per n8n workflow
      processing_metadata: {
        model: 'fal-ai/nano-banana/edit',
        seed: falData.seed || 42,
        inference_steps: falData.inference_steps || 50,
        guidance_scale: falData.guidance_scale || 7.5,
        prompt_used: prompt,
        avatar_url_used: avatarUrl,
        flat_lay_usage: {
          items_total: enhancedClothingItems.length,
          items_using_flat_lay: enhancedClothingItems.filter(item => item.usingFlatLay).length,
          flat_lay_items: enhancedClothingItems.filter(item => item.usingFlatLay).map(item => ({ id: item.id, name: item.name }))
        }
      },
      model_metadata: {
        fal_model: 'nano-banana/edit',
        processing_time: new Date().toISOString()
      }
    }

    const { data: savedResult, error: saveError } = await supabaseClient
      .from('virtual_tryon_results')
      .upsert(tryOnResult)
      .select()
      .single()

    if (saveError) {
      console.error('❌ Error saving to database:', saveError)
      if (creditReservation) {
        await refundTryOnCredit(supabaseClient, creditReservation)
        creditReservation = null
      }
      return new Response(
        JSON.stringify({
          success: false,
          error: `Database error: ${saveError.message}`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    console.log('✅ Virtual try-on completed successfully:', tryOnResult.id)

    // Step 7: Return success response
    const usageSummary = creditReservation
      ? {
          tier: creditReservation.tier,
          remainingTryOns: creditReservation.remainingCredits,
          introPeriodActive: creditReservation.introPeriodActive,
        }
      : allowUnlimitedTryOns
        ? { tier: 'test-mode', remainingTryOns: 'unlimited', introPeriodActive: false }
      : undefined

    const responsePayload: Record<string, unknown> = {
      success: true,
      message: 'Virtual try-on completed successfully',
      tryonResultId: tryOnResult.id,
      results: {
        imageUrl: tryonImageUrl,
        qualityScore: 85
      },
      metadata: {
        processingTime: new Date().toISOString(),
        outputFormat: 'image',
        avatarUsed: avatarUrl
      },
      executionId: `tryon_direct_${requestData.userId}_${Date.now()}`
    }

    if (usageSummary) {
      responsePayload.usageSummary = usageSummary
    }

    creditReservation = null

    return new Response(
      JSON.stringify(responsePayload),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('❌ Virtual try-on error:', error)
    console.error('❌ Error stack:', error.stack)

    if (creditReservation && supabaseClient) {
      await refundTryOnCredit(supabaseClient, creditReservation)
      creditReservation = null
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
