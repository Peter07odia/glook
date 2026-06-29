import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getAppleTransaction, type AppleEvaluation } from '../_shared/appleVerification.ts';

/**
 * Apple IAP Receipt Validation Edge Function
 *
 * Validates App Store purchases via the App Store Server API (StoreKit 2)
 * and activates the corresponding subscription tier in the database.
 */

const PRODUCT_TIER_MAP: Record<string, string> = {
  'com.glook.pro.monthly': 'pro',
  'com.glook.pro.yearly': 'pro',
};

const PRODUCT_BILLING_PERIOD: Record<string, 'monthly' | 'yearly'> = {
  'com.glook.pro.monthly': 'monthly',
  'com.glook.pro.yearly': 'yearly',
};

const ADD_ON_CREDITS: Record<string, { tryOns?: number; videos?: number }> = {
  'com.glook.tryonpack': { tryOns: 25 },
  'com.glook.videopack': { videos: 3 },
};

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || 'https://glook.store',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

function startOfUtcMonth(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0),
  );
}

function endOfUtcMonth(date: Date): Date {
  const start = startOfUtcMonth(date);
  return new Date(
    Date.UTC(
      start.getUTCFullYear(),
      start.getUTCMonth() + 1,
      1,
      0,
      0,
      0,
      0,
    ),
  );
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: CORS_HEADERS });
  }

  try {
    // --- Authentication: verify the caller's JWT ---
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

    // Use the authenticated user's ID — never trust client-supplied userId
    const userId = user.id;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const body = await req.json();
    const {
      productId,
      transactionId,
      purchaseToken,
      transactionDate,
      originalTransactionId,
      platform,
    } = body;

    if (!productId || !transactionId) {
      return new Response(
        JSON.stringify({
          success: false,
          message: 'Missing required fields: productId, transactionId',
        }),
        { status: 400, headers: CORS_HEADERS },
      );
    }

    console.log(
      `🍎 Validating Apple receipt: user=${userId} product=${productId} tx=${transactionId}`,
    );

    // Prevent replay: check if this transaction was already processed
    const { data: existingTx } = await supabase
      .from('iap_transactions')
      .select('id')
      .eq('transaction_id', transactionId)
      .maybeSingle();

    if (existingTx) {
      console.log('⚠️ Transaction already processed:', transactionId);
      const tier = PRODUCT_TIER_MAP[productId];
      if (tier) {
        // Re-assert entitlement in case the first attempt recorded the
        // transaction but failed to flip the profile. Only repair a profile
        // still marked 'free' — never overwrite an active subscription.
        const billingPeriod = PRODUCT_BILLING_PERIOD[productId] ?? 'monthly';
        await supabase
          .from('profiles')
          .update({
            subscription_tier: tier,
            subscription_source: 'apple_iap',
            subscription_billing_period: billingPeriod,
          })
          .eq('id', userId)
          .eq('subscription_tier', 'free');
        return new Response(
          JSON.stringify({
            success: true,
            tier,
            billingPeriod,
            message: 'Subscription already active.',
            alreadyProcessed: true,
          }),
          { status: 200, headers: CORS_HEADERS },
        );
      }
      // Add-ons must NOT re-credit on replay (prevents duplicate credits).
      return new Response(
        JSON.stringify({
          success: true,
          tier: 'add_on',
          message: 'Purchase already processed.',
          alreadyProcessed: true,
        }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    const environment =
      (Deno.env.get('APP_STORE_ENVIRONMENT') as 'sandbox' | 'production') ||
      'sandbox';

    // --- STRICT verification with Apple's App Store Server API ---
    // The transaction must verify against Apple before we record or activate.
    // If Apple cannot confirm it, reject — never trust client-reported data.
    let appleEval: AppleEvaluation;
    try {
      appleEval = await getAppleTransaction(transactionId, productId, environment);
    } catch (verifyError) {
      const msg = verifyError instanceof Error ? verifyError.message : 'verification error';
      console.error('🔐 Apple verification failed:', msg);
      return new Response(
        JSON.stringify({ success: false, message: 'Apple verification failed' }),
        { status: 402, headers: CORS_HEADERS },
      );
    }

    if (!appleEval.valid) {
      console.error('🔐 Apple verification: product mismatch', {
        claimed: productId,
        appleProduct: appleEval.productId,
      });
      return new Response(
        JSON.stringify({ success: false, message: 'Purchase could not be verified' }),
        { status: 402, headers: CORS_HEADERS },
      );
    }

    // Subscriptions must be active (not expired/revoked). Consumables have no
    // expiry, so isTransactionActive() returns true for them.
    const isSubscription = !!PRODUCT_TIER_MAP[productId];
    if (isSubscription && !appleEval.active) {
      console.error('🔐 Apple verification: subscription not active', { productId });
      return new Response(
        JSON.stringify({ success: false, message: 'Subscription is not active' }),
        { status: 402, headers: CORS_HEADERS },
      );
    }

    const validatedAt = new Date().toISOString();

    // Record the transaction (stamped as Apple-verified)
    const { error: txInsertError } = await supabase
      .from('iap_transactions')
      .insert({
        user_id: userId,
        transaction_id: transactionId,
        original_transaction_id:
          appleEval.originalTransactionId ?? originalTransactionId ?? transactionId,
        product_id: productId,
        purchase_token: purchaseToken,
        transaction_date: transactionDate
          ? new Date(transactionDate).toISOString()
          : new Date().toISOString(),
        platform: platform ?? 'ios',
        environment,
        status: 'completed',
        validated_at: validatedAt,
        validation_response: appleEval as unknown as Record<string, unknown>,
      });

    if (txInsertError) {
      console.error('⚠️ Failed to record transaction:', txInsertError.message);
      // Non-fatal: proceed with activation even if logging fails
    }

    // Determine what was purchased
    const tier = PRODUCT_TIER_MAP[productId];
    const addOnCredits = ADD_ON_CREDITS[productId];

    if (tier) {
      // Subscription purchase: update user's tier
      const now = new Date();
      const periodStart = startOfUtcMonth(now);
      const periodEnd = endOfUtcMonth(now);

      const billingPeriod = PRODUCT_BILLING_PERIOD[productId] ?? 'monthly';

      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          subscription_tier: tier,
          subscription_source: 'apple_iap',
          subscription_billing_period: billingPeriod,
          current_plan_started_at: now.toISOString(),
        })
        .eq('id', userId);

      if (profileError) {
        console.error('❌ Failed to update profile tier:', profileError.message);
        throw new Error(`Failed to activate subscription: ${profileError.message}`);
      }

      // Ensure usage_balances row exists for the new tier
      const TIER_CREDITS: Record<string, { tryOns: number; variations: number; videos: number }> = {
        pro: { tryOns: 50, variations: 30, videos: 2 },
      };

      const credits = TIER_CREDITS[tier] ?? { tryOns: 5, variations: 0, videos: 0 };

      const { data: existingUsage } = await supabase
        .from('usage_balances')
        .select('id, tryon_credits_used, video_credits_used')
        .eq('user_id', userId)
        .lte('period_start', now.toISOString())
        .gt('period_end', now.toISOString())
        .maybeSingle();

      if (existingUsage) {
        await supabase
          .from('usage_balances')
          .update({
            tier,
            tryon_credits_total: Math.max(
              credits.tryOns,
              existingUsage.tryon_credits_used ?? 0,
            ),
            variation_credits_total: Math.max(
              credits.variations,
              (existingUsage as { variation_credits_used?: number }).variation_credits_used ?? 0,
            ),
            video_credits_total: Math.max(
              credits.videos,
              existingUsage.video_credits_used ?? 0,
            ),
            updated_at: now.toISOString(),
          })
          .eq('id', existingUsage.id);
      } else {
        await supabase.from('usage_balances').insert({
          user_id: userId,
          tier,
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

      console.log(`✅ Subscription activated: tier=${tier} period=${billingPeriod} user=${userId}`);

      return new Response(
        JSON.stringify({
          success: true,
          tier,
          billingPeriod,
          message: `Glook Pro (${billingPeriod}) activated successfully.`,
        }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    if (addOnCredits) {
      // Add-on purchase: increment credits
      const now = new Date();
      const { data: usage } = await supabase
        .from('usage_balances')
        .select('id, tryon_credits_total, video_credits_total')
        .eq('user_id', userId)
        .lte('period_start', now.toISOString())
        .gt('period_end', now.toISOString())
        .maybeSingle();

      if (usage) {
        const updates: Record<string, unknown> = {
          updated_at: now.toISOString(),
        };
        if (addOnCredits.tryOns) {
          updates.tryon_credits_total =
            (usage.tryon_credits_total ?? 0) + addOnCredits.tryOns;
        }
        if (addOnCredits.videos) {
          updates.video_credits_total =
            (usage.video_credits_total ?? 0) + addOnCredits.videos;
        }

        await supabase
          .from('usage_balances')
          .update(updates)
          .eq('id', usage.id);
      } else {
        // No active balance row (e.g. an add-on bought without an active
        // subscription period). Create one so the purchased credits are not
        // silently dropped. Base tier stays 'free'; only the purchased
        // add-on credits are granted on top of zero.
        const periodStart = startOfUtcMonth(now);
        const periodEnd = endOfUtcMonth(now);
        await supabase.from('usage_balances').insert({
          user_id: userId,
          tier: 'free',
          period_start: periodStart.toISOString(),
          period_end: periodEnd.toISOString(),
          tryon_credits_total: addOnCredits.tryOns ?? 0,
          tryon_credits_used: 0,
          variation_credits_total: 0,
          variation_credits_used: 0,
          video_credits_total: addOnCredits.videos ?? 0,
          video_credits_used: 0,
          hourly_tryon_counters: {},
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        });
      }

      console.log(`✅ Add-on credits applied for user ${userId}`);

      return new Response(
        JSON.stringify({
          success: true,
          tier: 'add_on',
          message: 'Credits added successfully.',
          credits: addOnCredits,
        }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    return new Response(
      JSON.stringify({
        success: false,
        message: `Unknown product: ${productId}`,
      }),
      { status: 400, headers: CORS_HEADERS },
    );
  } catch (error) {
    console.error('❌ Receipt validation error:', error);
    const message =
      error instanceof Error ? error.message : 'Unknown validation error';
    return new Response(
      JSON.stringify({ success: false, message }),
      { status: 500, headers: CORS_HEADERS },
    );
  }
});
