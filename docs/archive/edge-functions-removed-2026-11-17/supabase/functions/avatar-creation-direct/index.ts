import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const ALLOWED_ORIGINS = [
  'https://colorsoflife.app',
  'https://www.colorsoflife.app',
  'colorsoflife://',
  'exp://192.168',
  'http://localhost:8081',
]

function getCorsHeaders(origin: string | null): Record<string, string> {
  const isAllowed = origin && ALLOWED_ORIGINS.some(allowed => {
    if (allowed.includes('192.168')) return origin.startsWith('exp://192.168')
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
  imageData: string;
  gender?: 'male' | 'female';
  processingSettings?: { qualityLevel?: 'high' | 'medium' | 'low'; outputFormat?: 'png' | 'jpeg' };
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
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    let supabaseClient;
    let finalUserId;
    let isAnonymous = false;

    if (authHeader && authHeader !== 'Bearer null' && authHeader !== 'Bearer undefined') {
      supabaseClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: authHeader } } });
      const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
      if (userError || !user) isAnonymous = true;
      else finalUserId = user.id;
    } else isAnonymous = true;

    if (isAnonymous) {
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (!serviceRoleKey) return new Response(JSON.stringify({ success: false, error: 'SUPABASE_SERVICE_ROLE_KEY not configured' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });
      supabaseClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
      if (!finalUserId) finalUserId = 'anonymous-user-' + Date.now();
    }

    const requestData: AvatarCreationRequest = await req.json();
    if (!isAnonymous) requestData.userId = finalUserId;
    if (!requestData.userId || !requestData.imageData) {
      return new Response(JSON.stringify({ success: false, error: 'Missing required fields: userId, imageData' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 });
    }

    const startTime = Date.now();
    const base64Data = requestData.imageData.replace(/^data:image\/[a-z]+;base64,/, '');
    const imageBuffer = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
    const fileName = `avatar-original-${requestData.userId}-${Date.now()}.png`;
    const { data: uploadData, error: uploadError } = await supabaseClient.storage.from('avatars').upload(fileName, imageBuffer, { contentType: 'image/png' });
    if (uploadError) return new Response(JSON.stringify({ success: false, error: `Image upload failed: ${uploadError.message}` }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });
    const { data: urlData } = supabaseClient.storage.from('avatars').getPublicUrl(uploadData.path);
    const originalImageUrl = urlData.publicUrl;

    const falApiKey = Deno.env.get('FAL_API_KEY');
    if (!falApiKey) throw new Error('FAL_API_KEY not configured');
    const malePrompt = "Transform this image into a male try-on avatar. Keep the same face, body shape, and hair, but replace the clothing with a plain fitted t-shirt and gym shorts. Use a neutral background suitable for digital outfit overlays. Make sure the shirt is untucked";
    const femalePrompt = "Transform this image into a female try-on avatar. Keep the same face, body shape, and hair, but replace the clothing with a fitted neutral dress or slim top and short skirt. Background should be simple and consistent for virtual try-on";
    const avatarPrompt = requestData.gender === 'male' ? malePrompt : femalePrompt;

    const falResponse = await fetch('https://fal.run/fal-ai/nano-banana/edit', {
      method: 'POST',
      headers: { 'Authorization': `Key ${falApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_urls: [originalImageUrl], prompt: avatarPrompt, num_images: 1, output_format: 'png', guidance_scale: 7.5, inference_steps: 50, seed: 42 })
    });

    if (!falResponse.ok) {
      const errorText = await falResponse.text();
      return new Response(JSON.stringify({ success: false, error: `fal.ai API error: ${errorText}` }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });
    }

    const falData: FalAiResponse = await falResponse.json();
    let avatarImageUrl: string | null = null;
    if (falData.images && falData.images.length > 0) avatarImageUrl = falData.images[0].url || (falData.images[0] as string);
    else if (falData.image) avatarImageUrl = typeof falData.image === 'string' ? falData.image : falData.image.url;
    else if (falData.output) avatarImageUrl = typeof falData.output === 'string' ? falData.output : falData.output.url;
    else return new Response(JSON.stringify({ success: false, error: 'No images found in fal.ai response' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });

    const generateUUID = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c == 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
    const avatarId = generateUUID();

    const { error: insertError } = await supabaseClient.from('user_avatars').insert({
      id: avatarId,
      user_id: requestData.userId,
      avatar_url: avatarImageUrl,
      original_image_url: originalImageUrl,
      background_removed_url: avatarImageUrl,
      avatar_generated_url: avatarImageUrl,
      processing_status: 'completed',
      avatar_type: 'ai_generated',
      is_primary: false,
      quality_score: 85,
      enhancement_metadata: { model: 'fal-ai/nano-banana/edit', prompt_used: avatarPrompt, seed: falData.seed || 42, inference_steps: falData.inference_steps || 50, guidance_scale: falData.guidance_scale || 7.5, processing_time_ms: Date.now() - startTime, single_step_processing: true },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).select().single();

    if (insertError) return new Response(JSON.stringify({ success: false, error: `Database error: ${insertError.message}` }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });

    return new Response(JSON.stringify({
      success: true,
      message: 'Avatar creation completed successfully',
      avatarId,
      results: { avatarUrl: avatarImageUrl, originalImageUrl, qualityScore: 85, processingTime: Date.now() - startTime },
      metadata: { processingTime: new Date().toISOString(), singleStepProcessing: true, model: 'fal-ai/nano-banana/edit' },
      executionId: `avatar_direct_${requestData.userId}_${Date.now()}`
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ success: false, error: error.message || 'Unknown error occurred' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });
  }
});
