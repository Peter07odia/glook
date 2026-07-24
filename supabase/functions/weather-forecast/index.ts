import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

const readFiniteNumber = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return json({ success: false, error: 'Authentication required' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const weatherApiKey = Deno.env.get('WEATHER_API_KEY');
    if (!supabaseUrl || !supabaseAnonKey || !weatherApiKey) {
      throw new Error('Server weather configuration is incomplete');
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: userError } = await authClient.auth.getUser();
    if (userError || !user) {
      return json({ success: false, error: 'Authentication invalid or expired' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const latitude = readFiniteNumber(body.latitude);
    const longitude = readFiniteNumber(body.longitude);
    const forwardedIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    const location = latitude !== null && longitude !== null
      ? `${latitude},${longitude}`
      : forwardedIp || 'auto:ip';

    const url = new URL('https://api.weatherapi.com/v1/forecast.json');
    url.searchParams.set('key', weatherApiKey);
    url.searchParams.set('q', location);
    url.searchParams.set('days', '7');
    url.searchParams.set('aqi', 'no');
    url.searchParams.set('alerts', 'no');

    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      console.error('WeatherAPI request failed', response.status);
      return json({ success: false, error: 'Weather provider request failed' }, 502);
    }

    return json({ success: true, weather: await response.json() });
  } catch (error) {
    console.error('weather-forecast failed', error);
    return json({ success: false, error: 'Unable to load weather right now' }, 500);
  }
});
