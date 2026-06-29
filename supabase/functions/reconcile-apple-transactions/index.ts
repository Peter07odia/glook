import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getAppleTransaction } from '../_shared/appleVerification.ts';

/**
 * Apple transaction reconciliation (verify-and-stamp).
 *
 * Admin-invoked. For each unvalidated iOS sandbox transaction with a current
 * Glook product, verify it against Apple's App Store Server API and:
 *   - stamp validated_at + validation_response with the outcome
 *   - if it's a valid, active subscription, ensure the profile is `pro`
 *   - if invalid/expired/revoked, stamp the failure and do NOT upgrade
 *
 * Never blindly upgrades. Legacy com.colorsoflife.* rows are skipped (old
 * test data, not current products). Apple 404s (sandbox record gone) are
 * recorded as skipped, not treated as a hard failure.
 */

const PRO_PRODUCTS = new Set([
  'com.glook.pro.monthly',
  'com.glook.pro.yearly',
]);

function billingPeriodFor(productId: string): 'monthly' | 'yearly' {
  return productId.endsWith('.yearly') ? 'yearly' : 'monthly';
}

serve(async (req: Request) => {
  // Admin guard: require the service-role key in a header. Never expose this
  // function publicly without it.
  const adminKey = req.headers.get('x-admin-key');
  if (!adminKey || adminKey !== Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) {
    return new Response(JSON.stringify({ success: false, message: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: txns, error } = await supabase
    .from('iap_transactions')
    .select('id, user_id, transaction_id, product_id, environment')
    .eq('platform', 'ios')
    .is('validated_at', null);

  if (error) {
    return new Response(JSON.stringify({ success: false, message: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let verified = 0;
  let activated = 0;
  let rejected = 0;
  let skippedLegacy = 0;
  let skippedNotFound = 0;

  for (const tx of txns ?? []) {
    // Skip legacy (pre-Glook) products — not current, not worth verifying.
    if (!tx.product_id.startsWith('com.glook.')) {
      skippedLegacy += 1;
      continue;
    }

    const env = (tx.environment as 'sandbox' | 'production') ?? 'sandbox';
    let evaluation;
    try {
      evaluation = await getAppleTransaction(tx.transaction_id, tx.product_id, env);
    } catch (e) {
      // Apple no longer has this sandbox record (404) or a transient error.
      // Stamp it as skipped so we don't re-attempt forever, but don't change
      // any entitlement.
      const message = e instanceof Error ? e.message : 'verification error';
      await supabase
        .from('iap_transactions')
        .update({
          validated_at: new Date().toISOString(),
          validation_response: { reconciled: true, skipped: true, reason: message },
        })
        .eq('id', tx.id);
      skippedNotFound += 1;
      continue;
    }

    // Stamp the verification outcome on the transaction row.
    await supabase
      .from('iap_transactions')
      .update({
        validated_at: new Date().toISOString(),
        validation_response: { reconciled: true, ...evaluation },
      })
      .eq('id', tx.id);
    verified += 1;

    const isPro = PRO_PRODUCTS.has(tx.product_id);
    if (evaluation.valid && evaluation.active && isPro) {
      // Only repair a profile that is not already pro — never downgrade or
      // overwrite an active subscription.
      await supabase
        .from('profiles')
        .update({
          subscription_tier: 'pro',
          subscription_source: 'apple_iap',
          subscription_billing_period: billingPeriodFor(tx.product_id),
        })
        .eq('id', tx.user_id)
        .eq('subscription_tier', 'free');
      activated += 1;
    } else if (isPro && !evaluation.active) {
      rejected += 1;
    }
  }

  return new Response(
    JSON.stringify({
      success: true,
      summary: { verified, activated, rejected, skippedLegacy, skippedNotFound },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
});
