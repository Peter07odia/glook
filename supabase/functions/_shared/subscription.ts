/**
 * Minimal subscription helper used by Edge Functions.
 * If a usage_balances row exists, we increment try-on usage and enforce the total.
 * If no row exists, we fall back to a very high allowance (test-friendly).
 */
export interface TryOnCreditReservation {
  tier: string;
  remainingCredits: number;
  introPeriodActive: boolean;
  usageBalanceId?: string;
  tryonCreditsUsed?: number;
  tryonCreditsTotal?: number;
}

const TEST_MODE_FALLBACK_CREDITS = 999_999; // Effectively unlimited for test environments

export async function consumeTryOnCredit(
  supabaseClient: any,
  userId: string
): Promise<TryOnCreditReservation> {
  const nowIso = new Date().toISOString();

  // Fetch current-period usage balance (monthly window)
  const { data: usage, error } = await supabaseClient
    .from('usage_balances')
    .select('id, tryon_credits_total, tryon_credits_used, period_start, period_end')
    .eq('user_id', userId)
    .lte('period_start', nowIso)
    .gt('period_end', nowIso)
    .maybeSingle();

  if (error) {
    console.warn('⚠️ usage_balances fetch error, falling back to test allowance:', error.message);
  }

  // If no usage record, allow with a large test allowance
  if (!usage) {
    return {
      tier: 'unknown',
      remainingCredits: TEST_MODE_FALLBACK_CREDITS,
      introPeriodActive: false,
      tryonCreditsUsed: 0,
      tryonCreditsTotal: TEST_MODE_FALLBACK_CREDITS,
    };
  }

  const total = usage.tryon_credits_total ?? 0;
  const used = usage.tryon_credits_used ?? 0;

  if (total > 0 && used >= total) {
    throw new Error('TRYON_LIMIT_EXCEEDED');
  }

  // Increment usage
  const { error: updateError } = await supabaseClient
    .from('usage_balances')
    .update({ tryon_credits_used: used + 1 })
    .eq('id', usage.id);

  if (updateError) {
    console.warn('⚠️ Failed to update try-on usage; proceeding anyway:', updateError.message);
  }

  const remaining = total > 0 ? Math.max(total - (used + 1), 0) : TEST_MODE_FALLBACK_CREDITS;

  return {
    tier: 'unknown',
    remainingCredits: remaining,
    introPeriodActive: false,
    usageBalanceId: usage.id,
    tryonCreditsUsed: used + 1,
    tryonCreditsTotal: total || TEST_MODE_FALLBACK_CREDITS,
  };
}

export async function refundTryOnCredit(
  supabaseClient: any,
  reservation: TryOnCreditReservation
): Promise<void> {
  if (!reservation?.usageBalanceId) return;

  const currentUsed = reservation.tryonCreditsUsed ?? 1;
  const newUsed = Math.max(currentUsed - 1, 0);

  const { error } = await supabaseClient
    .from('usage_balances')
    .update({ tryon_credits_used: newUsed })
    .eq('id', reservation.usageBalanceId);

  if (error) {
    console.warn('⚠️ Failed to refund try-on credit:', error.message);
  }
}
