// Authenticated proxy for Gem chat Gemini calls.
// Keeps the Gemini API key server-side and enforces a per-user daily cap so
// runaway or abusive clients cannot inflate the bill.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildGeminiPayload, meteringKind } from './payload.ts';
import { parseDailyLimit, parseToolRoundRatio } from './metering.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ALLOWED_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3-pro-image-preview']);
const MAX_BODY_BYTES = 8_000_000; // vision requests carry base64 images

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = requiredEnv('SUPABASE_URL');
    const geminiApiKey = requiredEnv('GEMINI_API_KEY');
    const serviceClient = createClient(supabaseUrl, requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    const { data: userData, error: userError } = await serviceClient.auth.getUser(token);
    if (userError || !userData?.user?.id) {
      return json({ success: false, code: 'UNAUTHENTICATED', error: 'Sign in to chat with Gem.' }, 401);
    }
    const userId = userData.user.id;

    const rawBody = await req.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return json({ success: false, error: 'Request too large' }, 413);
    }
    const body = JSON.parse(rawBody);
    const model = typeof body.model === 'string' ? body.model : 'gemini-2.5-flash';
    if (!ALLOWED_MODELS.has(model)) {
      return json({ success: false, error: `Model not allowed: ${model}` }, 400);
    }
    if (!Array.isArray(body.contents) || body.contents.length === 0) {
      return json({ success: false, error: 'contents is required' }, 400);
    }

    const url = new URL(req.url);
    const purpose = url.searchParams.get('purpose') || 'chat';
    const enableGrounding = Deno.env.get('CHAT_ENABLE_GROUNDING') !== 'false';
    const isStructuredOutput = Boolean(
      body.config && (body.config.responseMimeType === 'application/json' || body.config.responseSchema),
    );

    // Equip conversational styling chat turns with Google Search grounding by default
    // so Gem has live fashion intelligence (news, trends, drops, store links).
    if (
      purpose === 'chat' &&
      enableGrounding &&
      !isStructuredOutput &&
      (!Array.isArray(body.tools) || body.tools.length === 0)
    ) {
      body.tools = [{ googleSearch: {} }];
    }

    const today = new Date().toISOString().slice(0, 10);
    const dailyLimit = parseDailyLimit(Deno.env.get('CHAT_DAILY_MESSAGE_LIMIT'));
    if (meteringKind(body, model) === 'tool_round') {
      // Tool rounds answer a model function call; they get their own counter,
      // capped at ratio x min(today's typed messages, daily limit), minimum ratio x 1.
      const ratio = parseToolRoundRatio(Deno.env.get('CHAT_TOOL_ROUND_RATIO'));
      const { data: rounds, error: roundError } = await serviceClient.rpc('increment_chat_tool_round', {
        p_user_id: userId,
        p_day: today,
        p_max_ratio: ratio,
        p_daily_limit: dailyLimit,
      });
      if (roundError) {
        console.error('chat tool round increment failed:', roundError.message);
      } else if (Number(rounds) === -1) {
        return json({
          success: false,
          code: 'CHAT_LIMIT_EXCEEDED',
          error: 'tool_round_limit',
        }, 429);
      }
    } else {
      // Counts only while under the limit, so rejected requests cannot inflate
      // message_count (which also sets the tool-round allowance).
      const { data: count, error: usageError } = await serviceClient
        .rpc('increment_chat_usage_capped', { p_user_id: userId, p_day: today, p_limit: dailyLimit });
      if (usageError) {
        // Metering must never take chat down; log and continue.
        console.error('chat usage increment failed:', usageError.message);
      } else if (Number(count) > dailyLimit) {
        return json({
          success: false,
          code: 'CHAT_LIMIT_EXCEEDED',
          error: 'Daily chat limit reached. Please try again tomorrow.',
        }, 429);
      }
    }

    const geminiBase = `https://generativelanguage.googleapis.com/v1beta/models/${model}`;
    const geminiPayload = JSON.stringify(buildGeminiPayload(body));

    if (body.stream === true) {
      const upstream = await fetch(`${geminiBase}:streamGenerateContent?alt=sse&key=${geminiApiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: geminiPayload,
      });
      if (!upstream.ok || !upstream.body) {
        const detail = await upstream.text().catch(() => '');
        console.error('Gemini stream upstream error:', upstream.status, detail.slice(0, 500));
        return json({
          success: false,
          code: 'UPSTREAM_ERROR',
          error: `Gemini returned HTTP ${upstream.status}`,
        }, 502);
      }
      return new Response(upstream.body, {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' },
      });
    }

    const geminiResponse = await fetch(`${geminiBase}:generateContent?key=${geminiApiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: geminiPayload,
    });

    const geminiBody = await geminiResponse.text();
    if (!geminiResponse.ok) {
      console.error('Gemini upstream error:', geminiResponse.status, geminiBody.slice(0, 500));
      return json({
        success: false,
        code: 'UPSTREAM_ERROR',
        error: `Gemini returned HTTP ${geminiResponse.status}`,
      }, 502);
    }

    return new Response(geminiBody, {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('gemini-chat failed:', error);
    // Never relay raw error messages (they can name missing env vars).
    return json({
      success: false,
      error: 'Chat is temporarily unavailable. Please try again.',
    }, 500);
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}
