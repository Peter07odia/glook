import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  decodeJwsPayload,
  entitlementFromSubscriptionStatus,
  getAppleSubscriptionStatus,
} from '../_shared/appleVerification.ts';

/**
 * App Store Server Notifications V2 webhook.
 *
 * Apple POSTs a { signedPayload } JWS on subscription lifecycle events. We
 * decode it, find the user(s) by original_transaction_id, and update their
 * entitlement accordingly. Public endpoint (Apple sends no Supabase JWT).
 *
 * The pushed payload is NOT trusted: its signature is not verified here, so
 * anyone could POST a fake "DID_RENEW". It is used only to learn which
 * original transaction changed. The entitlement is then decided from Apple's
 * App Store Server API (Get All Subscription Statuses), called with our signed
 * API token, so a forged notification can only trigger an honest re-check.
 *
 * Apple status → entitlement: active or grace period keep pro; expired or
 * revoked (refund) mean free; billing retry changes nothing.
 *
 * Reference: https://developer.apple.com/documentation/appstoreservernotifications
 */

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('ok', { status: 200 });
  }

  let originalTransactionId: string | null = null;
  let notificationType = 'UNKNOWN';
  let subtype = '';
  let productId: string | null = null;
  let environmentHint: 'sandbox' | 'production' = 'production';

  try {
    const body = await req.json();
    const payload = decodeJwsPayload(body.signedPayload);
    notificationType = String(payload.notificationType ?? 'UNKNOWN');
    subtype = String(payload.subtype ?? '');

    const data = payload.data as { signedTransactionInfo?: string; environment?: string } | undefined;
    if (data?.environment === 'Sandbox') environmentHint = 'sandbox';
    if (data?.signedTransactionInfo) {
      const tx = decodeJwsPayload(data.signedTransactionInfo);
      originalTransactionId = tx.originalTransactionId ? String(tx.originalTransactionId) : null;
      productId = tx.productId ? String(tx.productId) : null;
    }
  } catch (e) {
    console.error('⚠️ Failed to decode notification:', e instanceof Error ? e.message : e);
    // Return 200 so Apple does not retry a malformed/unparseable payload forever.
    return new Response('ok', { status: 200 });
  }

  console.log(
    `🔔 Apple notification: type=${notificationType} subtype=${subtype} otx=${originalTransactionId} product=${productId}`,
  );

  if (!originalTransactionId) {
    return new Response('ok', { status: 200 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // Map the notification to every user that owns this original transaction.
  const { data: rows } = await supabase
    .from('iap_transactions')
    .select('user_id')
    .eq('original_transaction_id', originalTransactionId);

  const userIds = [...new Set((rows ?? []).map((r) => r.user_id))];
  if (userIds.length === 0) {
    console.log('🔔 No matching user for original transaction:', originalTransactionId);
    return new Response('ok', { status: 200 });
  }

  // Ask Apple for the subscription's real current state; never act on the payload.
  let verified: Awaited<ReturnType<typeof getAppleSubscriptionStatus>>;
  try {
    verified = await getAppleSubscriptionStatus(originalTransactionId, environmentHint);
  } catch (e) {
    console.error('⚠️ Apple status lookup failed:', e instanceof Error ? e.message : e);
    // Non-200 makes Apple retry the notification later.
    return new Response('retry', { status: 503 });
  }
  if (!verified) {
    console.log('🔔 Apple does not know this subscription; ignoring:', originalTransactionId);
    return new Response('ok', { status: 200 });
  }

  const entitlement = entitlementFromSubscriptionStatus(verified.status);
  console.log(
    `🔔 Verified with Apple: status=${verified.status} product=${verified.productId} env=${verified.environment} → ${entitlement ?? 'no change'} (notification said ${notificationType})`,
  );

  for (const uid of userIds) {
    if (entitlement === 'free') {
      await supabase
        .from('profiles')
        .update({ subscription_tier: 'free', subscription_billing_period: null })
        .eq('id', uid);
      console.log(`🔻 Downgraded user ${uid} to free (Apple status ${verified.status})`);
    } else if (entitlement === 'pro') {
      const billingPeriod = verified.productId?.endsWith('.yearly') ? 'yearly' : 'monthly';
      await supabase
        .from('profiles')
        .update({
          subscription_tier: 'pro',
          subscription_source: 'apple_iap',
          subscription_billing_period: billingPeriod,
        })
        .eq('id', uid);
      console.log(`🔺 Kept/activated pro for user ${uid} (Apple status ${verified.status})`);
    } else {
      console.log(`ℹ️ No entitlement change for user ${uid} (Apple status ${verified.status})`);
    }
  }

  return new Response('ok', { status: 200 });
});
