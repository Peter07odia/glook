/**
 * Subscription helpers for Edge Functions.
 *
 * Reads and increments the appropriate usage column on usage_balances.
 * Each helper enforces the "total" column when present and throws a
 * standardized error code when exhausted. If no usage_balances row exists
 * for the user, falls back to a high test allowance.
 *
 * Wired callers today:
 *   - consumeTryOnCredit + refundTryOnCredit: used by virtual-tryon flow
 * Not yet wired (TODO follow-up):
 *   - consumeVariationCredit: should be called by gemini-virtual-tryon when
 *     operation === 'generate_variation'
 *   - consumeVideoCredit + refundVideoCredit: should be called by
 *     veo-video-generation before submitting a generation job
 */

type CreditField = 'tryon' | 'variation' | 'video';

export interface CreditReservation {
  tier: string;
  field: CreditField;
  remainingCredits: number;
  introPeriodActive: boolean;
  usageBalanceId?: string;
  creditsUsed?: number;
  creditsTotal?: number;
}

// Legacy alias kept for existing imports.
export type TryOnCreditReservation = CreditReservation & {
  tryonCreditsUsed?: number;
  tryonCreditsTotal?: number;
};

const TEST_MODE_FALLBACK_CREDITS = 999_999; // Effectively unlimited for test environments

const FIELD_COLUMNS: Record<CreditField, { used: string; total: string; errorCode: string }> = {
  tryon: {
    used: 'tryon_credits_used',
    total: 'tryon_credits_total',
    errorCode: 'TRYON_LIMIT_EXCEEDED',
  },
  variation: {
    used: 'variation_credits_used',
    total: 'variation_credits_total',
    errorCode: 'VARIATION_LIMIT_EXCEEDED',
  },
  video: {
    used: 'video_credits_used',
    total: 'video_credits_total',
    errorCode: 'VIDEO_LIMIT_EXCEEDED',
  },
};

async function consumeCredit(
  supabaseClient: any,
  userId: string,
  field: CreditField,
): Promise<CreditReservation> {
  const nowIso = new Date().toISOString();
  const columns = FIELD_COLUMNS[field];

  const { data: usage, error } = await supabaseClient
    .from('usage_balances')
    .select(`id, ${columns.total}, ${columns.used}, period_start, period_end`)
    .eq('user_id', userId)
    .lte('period_start', nowIso)
    .gt('period_end', nowIso)
    .maybeSingle();

  if (error) {
    console.warn(`⚠️ usage_balances fetch error (${field}), falling back to test allowance:`, error.message);
  }

  if (!usage) {
    const allowTestFallback =
      (Deno.env.get('ALLOW_TEST_CREDIT_FALLBACK') || '').toLowerCase() === 'true';
    if (!allowTestFallback) {
      // Production: no balance row means no entitlement. Do not grant credits.
      throw new Error('NO_USAGE_BALANCE');
    }
    return {
      tier: 'unknown',
      field,
      remainingCredits: TEST_MODE_FALLBACK_CREDITS,
      introPeriodActive: false,
      creditsUsed: 0,
      creditsTotal: TEST_MODE_FALLBACK_CREDITS,
    };
  }

  const total = (usage as Record<string, number | null>)[columns.total] ?? 0;
  const used = (usage as Record<string, number | null>)[columns.used] ?? 0;

  if (total > 0 && used >= total) {
    throw new Error(columns.errorCode);
  }

  const { error: updateError } = await supabaseClient
    .from('usage_balances')
    .update({ [columns.used]: used + 1 })
    .eq('id', usage.id);

  if (updateError) {
    console.warn(`⚠️ Failed to update ${field} usage; proceeding anyway:`, updateError.message);
  }

  const remaining = total > 0 ? Math.max(total - (used + 1), 0) : TEST_MODE_FALLBACK_CREDITS;

  return {
    tier: 'unknown',
    field,
    remainingCredits: remaining,
    introPeriodActive: false,
    usageBalanceId: usage.id,
    creditsUsed: used + 1,
    creditsTotal: total || TEST_MODE_FALLBACK_CREDITS,
  };
}

async function refundCredit(
  supabaseClient: any,
  reservation: CreditReservation,
): Promise<void> {
  if (!reservation?.usageBalanceId) return;
  const columns = FIELD_COLUMNS[reservation.field];
  const currentUsed = reservation.creditsUsed ?? 1;
  const newUsed = Math.max(currentUsed - 1, 0);

  const { error } = await supabaseClient
    .from('usage_balances')
    .update({ [columns.used]: newUsed })
    .eq('id', reservation.usageBalanceId);

  if (error) {
    console.warn(`⚠️ Failed to refund ${reservation.field} credit:`, error.message);
  }
}

export async function consumeTryOnCredit(
  supabaseClient: any,
  userId: string,
): Promise<TryOnCreditReservation> {
  const result = await consumeCredit(supabaseClient, userId, 'tryon');
  return {
    ...result,
    tryonCreditsUsed: result.creditsUsed,
    tryonCreditsTotal: result.creditsTotal,
  };
}

export async function refundTryOnCredit(
  supabaseClient: any,
  reservation: TryOnCreditReservation,
): Promise<void> {
  return refundCredit(supabaseClient, { ...reservation, field: 'tryon' });
}

export async function consumeVariationCredit(
  supabaseClient: any,
  userId: string,
): Promise<CreditReservation> {
  return consumeCredit(supabaseClient, userId, 'variation');
}

export async function refundVariationCredit(
  supabaseClient: any,
  reservation: CreditReservation,
): Promise<void> {
  return refundCredit(supabaseClient, { ...reservation, field: 'variation' });
}

export async function consumeVideoCredit(
  supabaseClient: any,
  userId: string,
): Promise<CreditReservation> {
  return consumeCredit(supabaseClient, userId, 'video');
}

export async function refundVideoCredit(
  supabaseClient: any,
  reservation: CreditReservation,
): Promise<void> {
  return refundCredit(supabaseClient, { ...reservation, field: 'video' });
}
