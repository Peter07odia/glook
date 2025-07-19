import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface ImageUploadRequest {
  imageUri: string
  searchId: string
  userId?: string
  imageData?: string // Base64 encoded image data
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const { imageUri, searchId, userId = 'anonymous', imageData }: ImageUploadRequest = await req.json()

    console.log('🖼️ Image upload request:', { 
      imageUri: imageUri?.substring(0, 50) + '...', 
      searchId, 
      userId,
      hasImageData: !!imageData
    })

    // If it's already a public URL, return it directly
    if (imageUri?.startsWith('http://') || imageUri?.startsWith('https://')) {
      console.log('✅ Already a public URL, returning as-is')
      return new Response(
        JSON.stringify({
          success: true,
          publicUrl: imageUri,
          message: 'Image URL is already public',
          searchId
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200 
        }
      )
    }

    // If we have base64 image data, upload it to Supabase Storage
    if (imageData) {
      console.log('📤 Uploading base64 image data to Supabase Storage...')
      
      // Generate unique filename
      const timestamp = Date.now()
      const randomId = Math.random().toString(36).substring(2)
      const filename = `search_${searchId}_${timestamp}_${randomId}.jpg`
      const bucketPath = `${userId}/${filename}`

      // Convert base64 to blob
      const base64Data = imageData.replace(/^data:image\/[a-z]+;base64,/, '')
      const imageBuffer = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0))

      // Upload to Supabase Storage
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('search-images')
        .upload(bucketPath, imageBuffer, {
          contentType: 'image/jpeg',
          cacheControl: '3600'
        })

      if (uploadError) {
        throw new Error(`Upload failed: ${uploadError.message}`)
      }

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('search-images')
        .getPublicUrl(bucketPath)

      console.log('✅ Image uploaded successfully:', publicUrl)

      return new Response(
        JSON.stringify({
          success: true,
          publicUrl,
          uploadPath: bucketPath,
          message: 'Image uploaded successfully',
          searchId
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200 
        }
      )
    }

    // If we have a local file path but no image data, instruct the mobile app
    if (imageUri?.startsWith('file://') || 
        imageUri?.includes('/var/mobile/') || 
        imageUri?.includes('/data/user/') ||
        imageUri?.includes('content://')) {
      
      console.log('📱 Local file path detected - need image data for upload')
      
      return new Response(
        JSON.stringify({
          success: false,
          error: 'IMAGE_DATA_REQUIRED',
          message: 'Please provide base64 image data for upload',
          instructions: {
            step1: 'Convert local image to base64',
            step2: 'Send request again with imageData field',
            example: {
              imageUri: imageUri,
              imageData: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD...',
              searchId: searchId,
              userId: userId
            }
          },
          searchId
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 422 
        }
      )
    }

    // Invalid image URI
    throw new Error('Invalid image URI - must be HTTP URL or local file path with image data')

  } catch (error) {
    console.error('❌ Image upload error:', error)
    
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || 'Image upload failed',
        searchId: null
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    )
  }
}) 