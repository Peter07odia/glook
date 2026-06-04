import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import {
  buildGooglePlayPurchaseUrl,
  getGooglePlayProduct,
  isGoogleProductPurchased,
  isGoogleSubscriptionActive,
  type GoogleProductPurchase,
  type GoogleSubscriptionPurchase,
} from './google-play-model.ts';

const DEFAULT_PACKAGE_NAME = 'com.glook.mobile';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ANDROID_PUBLISHER_SCOPE =
  'https://www.googleapis.com/auth/androidpublisher';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || 'https://glook.store',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

function base64UrlEncode(input: string | ArrayBuffer): string {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : new Uint8Array(input);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToPkcs8(privateKey: string): ArrayBuffer {
  const normalized = privateKey
    .replace(/\\n/g, '\n')
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s/g, '');
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function signJwt({
  clientEmail,
  privateKey,
}: {
  clientEmail: string;
  privateKey: string;
}): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: clientEmail,
    scope: GOOGLE_ANDROID_PUBLISHER_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    exp: nowSeconds + 3600,
    iat: nowSeconds,
  };
  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(
    JSON.stringify(payload),
  )}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

function getGoogleServiceAccount():
  | { clientEmail: string; privateKey: string }
  | null {
  const serviceAccountJson = Deno.env.get('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON');
  if (serviceAccountJson) {
    const parsed = JSON.parse(serviceAccountJson);
    if (parsed.client_email && parsed.private_key) {
      return {
        clientEmail: parsed.client_email,
        privateKey: parsed.private_key,
      };
    }
  }

  const clientEmail = Deno.env.get('GOOGLE_PLAY_CLIENT_EMAIL');
  const privateKey = Deno.env.get('GOOGLE_PLAY_PRIVATE_KEY');
  if (clientEmail && privateKey) {
    return { clientEmail, privateKey };
  }

  return null;
}

async function getGoogleAccessToken(): Promise<string> {
  const serviceAccount = getGoogleServiceAccount();
  if (!serviceAccount) {
    throw new Error('Google Play service account credentials are not configured');
  }

  const assertion = await signJwt(serviceAccount);
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const json = await response.json();
  if (!response.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || 'Google OAuth token request failed');
  }

  return json.access_token as string;
}

async function fetchGooglePurchase({
  packageName,
  productId,
  purchaseToken,
  accessToken,
}: {
  packageName: string;
  productId: string;
  purchaseToken: string;
  accessToken: string;
}): Promise<GoogleProductPurchase | GoogleSubscriptionPurchase> {
  const response = await fetch(
    buildGooglePlayPurchaseUrl({ packageName, productId, purchaseToken }),
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  const json = await response.json();
  if (!response.ok) {
    const message = json?.error?.message || json?.error_description || 'Google Play purchase validation failed';
    throw new Error(message);
  }
  return json;
}

async function acknowledgeGooglePurchase({
  packageName,
  productId,
  purchaseToken,
  accessToken,
}: {
  packageName: string;
  productId: string;
  purchaseToken: string;
  accessToken: string;
}): Promise<void> {
  const url = `${buildGooglePlayPurchaseUrl({
    packageName,
    productId,
    purchaseToken,
  })}:acknowledge`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });

  if (!response.ok && response.status !== 409) {
    const json = await response.json().catch(() => null);
    console.warn('Google Play acknowledge failed:', json ?? response.status);
  }
}

function startOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0));
}

function endOfUtcMonth(date: Date): Date {
  const start = startOfUtcMonth(date);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1, 0, 0, 0, 0));
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      return new Response(
        JSON.stringify({ success: false, message: 'Authentication required' }),
        { status: 401, headers: CORS_HEADERS },
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user }, error: userError } = await authClient.auth.getUser();
    if (userError || !user) {
      return new Response(
        JSON.stringify({ success: false, message: 'Authentication invalid or expired' }),
        { status: 401, headers: CORS_HEADERS },
      );
    }

    const body = await req.json();
    const productId = String(body.productId ?? '');
    const purchaseToken = String(body.purchaseToken ?? '');
    const packageName = String(body.packageName ?? DEFAULT_PACKAGE_NAME);
    const transactionId = body.transactionId ? String(body.transactionId) : null;
    const transactionDate = body.transactionDate
      ? new Date(body.transactionDate).toISOString()
      : new Date().toISOString();

    if (!productId || !purchaseToken) {
      return new Response(
        JSON.stringify({ success: false, message: 'Missing required fields: productId, purchaseToken' }),
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const product = getGooglePlayProduct(productId);
    if (!product) {
      return new Response(
        JSON.stringify({ success: false, message: `Unknown Google Play product: ${productId}` }),
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: existingTx } = await supabase
      .from('iap_transactions')
      .select('id')
      .eq('platform', 'android')
      .eq('product_id', productId)
      .eq('purchase_token', purchaseToken)
      .maybeSingle();

    if (existingTx) {
      return new Response(
        JSON.stringify({
          success: true,
          tier: product.kind === 'subscription' ? product.tier : 'add_on',
          billingPeriod: product.kind === 'subscription' ? product.billingPeriod : undefined,
          credits: product.kind === 'consumable' ? product.credits : undefined,
          alreadyProcessed: true,
          message: 'Transaction already processed',
        }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    const accessToken = await getGoogleAccessToken();
    const googlePurchase = await fetchGooglePurchase({
      packageName,
      productId,
      purchaseToken,
      accessToken,
    });

    if (product.kind === 'subscription' && !isGoogleSubscriptionActive(googlePurchase)) {
      return new Response(
        JSON.stringify({ success: false, message: 'Google Play subscription is not active' }),
        { status: 400, headers: CORS_HEADERS },
      );
    }

    if (product.kind === 'consumable' && !isGoogleProductPurchased(googlePurchase)) {
      return new Response(
        JSON.stringify({ success: false, message: 'Google Play product purchase is not completed' }),
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const now = new Date();
    const orderId = 'orderId' in googlePurchase ? googlePurchase.orderId ?? null : null;
    const resolvedTransactionId =
      transactionId || orderId || `${productId}:${purchaseToken}`;

    const { error: txInsertError } = await supabase
      .from('iap_transactions')
      .insert({
        user_id: user.id,
        transaction_id: resolvedTransactionId,
        original_transaction_id: resolvedTransactionId,
        google_order_id: orderId,
        product_id: productId,
        purchase_token: purchaseToken,
        transaction_date: transactionDate,
        platform: 'android',
        environment: Deno.env.get('GOOGLE_PLAY_ENVIRONMENT') || 'production',
        status: 'completed',
        entitlement_kind: product.kind,
        validation_response: googlePurchase,
        validated_at: now.toISOString(),
      });

    if (txInsertError) {
      if (txInsertError.code === '23505') {
        return new Response(
          JSON.stringify({
            success: true,
            tier: product.kind === 'subscription' ? product.tier : 'add_on',
            alreadyProcessed: true,
            message: 'Transaction already processed',
          }),
          { status: 200, headers: CORS_HEADERS },
        );
      }
      throw new Error(`Failed to record Google Play transaction: ${txInsertError.message}`);
    }

    if (product.kind === 'subscription') {
      const periodStart = startOfUtcMonth(now);
      const periodEnd = endOfUtcMonth(now);
      const credits = { tryOns: 50, variations: 30, videos: 2 };

      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          subscription_tier: product.tier,
          subscription_source: 'google_play',
          subscription_billing_period: product.billingPeriod,
          current_plan_started_at: now.toISOString(),
        })
        .eq('id', user.id);

      if (profileError) {
        throw new Error(`Failed to activate subscription: ${profileError.message}`);
      }

      const { data: existingUsage } = await supabase
        .from('usage_balances')
        .select('id, tryon_credits_used, variation_credits_used, video_credits_used')
        .eq('user_id', user.id)
        .lte('period_start', now.toISOString())
        .gt('period_end', now.toISOString())
        .maybeSingle();

      if (existingUsage) {
        await supabase
          .from('usage_balances')
          .update({
            tier: product.tier,
            tryon_credits_total: Math.max(credits.tryOns, existingUsage.tryon_credits_used ?? 0),
            variation_credits_total: Math.max(credits.variations, existingUsage.variation_credits_used ?? 0),
            video_credits_total: Math.max(credits.videos, existingUsage.video_credits_used ?? 0),
            updated_at: now.toISOString(),
          })
          .eq('id', existingUsage.id);
      } else {
        await supabase.from('usage_balances').insert({
          user_id: user.id,
          tier: product.tier,
          period_start: periodStart.toISOString(),
          period_end: periodEnd.toISOString(),
          tryon_credits_total: credits.tryOns,
          tryon_credits_used: 0,
          variation_credits_total: credits.variations,
          variation_credits_used: 0,
          video_credits_total: credits.videos,
          video_credits_used: 0,
          hourly_tryon_counters: {},
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        });
      }

      await acknowledgeGooglePurchase({ packageName, productId, purchaseToken, accessToken });

      return new Response(
        JSON.stringify({
          success: true,
          tier: product.tier,
          billingPeriod: product.billingPeriod,
          message: `Glook Pro (${product.billingPeriod}) activated successfully.`,
        }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    const { data: usage } = await supabase
      .from('usage_balances')
      .select('id, tryon_credits_total, video_credits_total')
      .eq('user_id', user.id)
      .lte('period_start', now.toISOString())
      .gt('period_end', now.toISOString())
      .maybeSingle();

    if (usage) {
      const updates: Record<string, unknown> = { updated_at: now.toISOString() };
      if (product.credits.tryOns) {
        updates.tryon_credits_total =
          (usage.tryon_credits_total ?? 0) + product.credits.tryOns;
      }
      if (product.credits.videos) {
        updates.video_credits_total =
          (usage.video_credits_total ?? 0) + product.credits.videos;
      }

      await supabase.from('usage_balances').update(updates).eq('id', usage.id);
    }

    return new Response(
      JSON.stringify({
        success: true,
        tier: 'add_on',
        credits: product.credits,
        message: 'Credits added successfully.',
      }),
      { status: 200, headers: CORS_HEADERS },
    );
  } catch (error) {
    console.error('Google Play validation error:', error);
    return new Response(
      JSON.stringify({
        success: false,
        message: error instanceof Error ? error.message : 'Unknown validation error',
      }),
      { status: 500, headers: CORS_HEADERS },
    );
  }
});
