import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = requiredEnv('SUPABASE_URL');
    const supabaseAnonKey = requiredEnv('SUPABASE_ANON_KEY');
    const supabaseServiceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    const authHeader = req.headers.get('Authorization');

    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return json({ success: false, error: 'Authentication required' }, 401);
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: userError } = await authClient.auth.getUser();
    if (userError || !user) {
      return json({ success: false, error: 'Authentication invalid or expired' }, 401);
    }

    const body = await req.json();
    const deviceId = typeof body.deviceId === 'string' && body.deviceId.trim()
      ? body.deviceId.trim()
      : null;
    const expoPushToken = typeof body.expoPushToken === 'string' && body.expoPushToken.trim()
      ? body.expoPushToken.trim()
      : null;
    const platform = body.platform === 'android' ? 'android' : 'ios';

    if (!deviceId) {
      return json({ success: false, error: 'deviceId is required' }, 400);
    }

    if (!expoPushToken) {
      return json({ success: false, error: 'expoPushToken is required' }, 400);
    }

    const now = new Date().toISOString();
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error: revokeDevicePushError } = await serviceClient
      .from('user_push_tokens')
      .update({ enabled: false, updated_at: now })
      .eq('device_id', deviceId)
      .neq('user_id', user.id)
      .eq('enabled', true);

    if (revokeDevicePushError) {
      throw new Error(`Failed to disable previous push token device owner: ${revokeDevicePushError.message}`);
    }

    const { error: revokeTokenPushError } = await serviceClient
      .from('user_push_tokens')
      .update({ enabled: false, updated_at: now })
      .eq('expo_push_token', expoPushToken)
      .neq('user_id', user.id)
      .eq('enabled', true);

    if (revokeTokenPushError) {
      throw new Error(`Failed to disable previous Expo push token owner: ${revokeTokenPushError.message}`);
    }

    const { error: pushError } = await serviceClient
      .from('user_push_tokens')
      .upsert({
        user_id: user.id,
        expo_push_token: expoPushToken,
        platform,
        device_id: deviceId,
        enabled: true,
        last_seen_at: now,
        updated_at: now,
      }, { onConflict: 'user_id,expo_push_token' });

    if (pushError) {
      throw new Error(`Failed to store push token: ${pushError.message}`);
    }

    return json({
      success: true,
      data: {
        userId: user.id,
        deviceId,
      },
    });
  } catch (error) {
    console.error('push-register-device failed:', error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }, 500);
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}
