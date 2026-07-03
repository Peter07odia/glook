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
    const platform = body.platform === 'android' ? 'android' : 'ios';
    const expoPushToken = typeof body.expoPushToken === 'string' && body.expoPushToken.trim()
      ? body.expoPushToken.trim()
      : null;

    if (!deviceId) {
      return json({ success: false, error: 'deviceId is required' }, 400);
    }

    const widgetToken = createOpaqueToken();
    const tokenHash = await sha256Hex(widgetToken);
    const now = new Date().toISOString();
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error: revokeDeviceError } = await serviceClient
      .from('widget_devices')
      .update({ revoked_at: now, updated_at: now })
      .eq('device_id', deviceId)
      .neq('user_id', user.id)
      .is('revoked_at', null);

    if (revokeDeviceError) {
      throw new Error(`Failed to revoke previous widget device owner: ${revokeDeviceError.message}`);
    }

    const { error: revokePushError } = await serviceClient
      .from('user_push_tokens')
      .update({ enabled: false, updated_at: now })
      .eq('device_id', deviceId)
      .neq('user_id', user.id)
      .eq('enabled', true);

    if (revokePushError) {
      throw new Error(`Failed to disable previous widget push token: ${revokePushError.message}`);
    }

    const { error: deviceError } = await serviceClient
      .from('widget_devices')
      .upsert({
        user_id: user.id,
        device_id: deviceId,
        platform,
        token_hash: tokenHash,
        revoked_at: null,
        last_seen_at: now,
        updated_at: now,
      }, { onConflict: 'user_id,device_id' });

    if (deviceError) {
      throw new Error(`Failed to register widget device: ${deviceError.message}`);
    }

    if (expoPushToken) {
      const { error: pushError } = await serviceClient
        .from('user_push_tokens')
        .upsert({
          user_id: user.id,
          expo_push_token: expoPushToken,
          platform,
          device_id: deviceId,
          enabled: true,
          updated_at: now,
        }, { onConflict: 'user_id,expo_push_token' });

      if (pushError) {
        throw new Error(`Failed to store push token: ${pushError.message}`);
      }
    }

    return json({
      success: true,
      data: {
        userId: user.id,
        widgetToken,
        widgetEndpoint: `${supabaseUrl}/functions/v1/widget-daily-look`,
      },
    });
  } catch (error) {
    console.error('widget-register-device failed:', error);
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

function createOpaqueToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
