import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { decodeJwsPayload } from '../_shared/appleVerification.ts';

/**
 * App Store Server Notifications V2 webhook.
 *
 * Apple POSTs a { signedPayload } JWS on subscription lifecycle events. We
 * decode it, find the user(s) by original_transaction_id, and update their
 * entitlement accordingly. Public endpoint (Apple sends no Supabase JWT);
 * safe because it only acts on Apple-signed payloads mapped to existing
 * transactions.
 *
 * Notification types:
 *   Upgrade/keep pro: SUBSCRIBED, DID_RENEW, DID_CHANGE_RENEWAL_STATUS (on)
 *   Downgrade to free: EXPIRED, GRACE_PERIOD_EXPIRED, REVOKE, REFUND
 *
 * Reference: https://developer.apple.com/documentation/appstoreservernotifications
 */

const DOWNGRADE = new Set([
  'EXPIRED',
  'GRACE_PERIOD_EXPIRED',
  'REVOKE',
  'REFUND',
]);

const UPGRADE = new Set([
  'SUBSCRIBED',
  'DID_RENEW',
  'OFFER_REDEEMED',
]);

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('ok', { status: 200 });
  }

  let originalTransactionId: string | null = null;
  let notificationType = 'UNKNOWN';
  let subtype = '';
  let productId: string | null = null;

  try {
    const body = await req.json();
    const payload = decodeJwsPayload(body.signedPayload);
    notificationType = String(payload.notificationType ?? 'UNKNOWN');
    subtype = String(payload.subtype ?? '');

    const data = payload.data as { signedTransactionInfo?: string } | undefined;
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

  const isDowngrade = DOWNGRADE.has(notificationType);
  // DID_CHANGE_RENEWAL_STATUS with subtype AUTO_RENEW_DISABLED is just the user
  // turning off renewal — they keep access until expiry, so do NOT downgrade.
  const isUpgrade =
    UPGRADE.has(notificationType) ||
    (notificationType === 'DID_CHANGE_RENEWAL_STATUS' && subtype === 'AUTO_RENEW_ENABLED');

  for (const uid of userIds) {
    if (isDowngrade) {
      await supabase
        .from('profiles')
        .update({ subscription_tier: 'free', subscription_billing_period: null })
        .eq('id', uid);
      console.log(`🔻 Downgraded user ${uid} to free (${notificationType})`);
    } else if (isUpgrade) {
      const billingPeriod = productId?.endsWith('.yearly') ? 'yearly' : 'monthly';
      await supabase
        .from('profiles')
        .update({
          subscription_tier: 'pro',
          subscription_source: 'apple_iap',
          subscription_billing_period: billingPeriod,
        })
        .eq('id', uid);
      console.log(`🔺 Kept/activated pro for user ${uid} (${notificationType})`);
    } else {
      console.log(`ℹ️ No entitlement change for ${notificationType} (user ${uid})`);
    }
  }

  return new Response('ok', { status: 200 });
});
