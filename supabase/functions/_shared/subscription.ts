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

const FREE_TIER_CREDITS = { tryon: 5, variation: 0, video: 0 } as const;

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

  let usageRow = usage;

  if (!usageRow) {
    const allowTestFallback =
      (Deno.env.get('ALLOW_TEST_CREDIT_FALLBACK') || '').toLowerCase() === 'true';
    if (allowTestFallback) {
      return {
        tier: 'unknown',
        field,
        remainingCredits: TEST_MODE_FALLBACK_CREDITS,
        introPeriodActive: false,
        creditsUsed: 0,
        creditsTotal: TEST_MODE_FALLBACK_CREDITS,
      };
    }

    // Auto-provision a free-tier usage row for the current month (self-healing).
    // Free users are never seeded elsewhere; without this they'd be blocked.
    const now = new Date();
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

    const { data: created, error: provisionError } = await supabaseClient
      .from('usage_balances')
      .upsert({
        user_id: userId,
        tier: 'free',
        period_start: periodStart.toISOString(),
        period_end: periodEnd.toISOString(),
        tryon_credits_total: FREE_TIER_CREDITS.tryon,
        tryon_credits_used: 0,
        variation_credits_total: FREE_TIER_CREDITS.variation,
        variation_credits_used: 0,
        video_credits_total: FREE_TIER_CREDITS.video,
        video_credits_used: 0,
      }, { onConflict: 'user_id,period_start' })
      .select(`id, ${columns.total}, ${columns.used}, period_start, period_end`)
      .maybeSingle();

    if (provisionError || !created) {
      console.warn('⚠️ Failed to auto-provision free usage row:', provisionError?.message);
      throw new Error('NO_USAGE_BALANCE');
    }
    usageRow = created;
  }

  const total = (usageRow as Record<string, number | null>)[columns.total] ?? 0;
  const used = (usageRow as Record<string, number | null>)[columns.used] ?? 0;

  // total === 0 means zero credits for this field (e.g. free tier variations/videos) → blocked.
  if (used >= total) {
    throw new Error(columns.errorCode);
  }

  const { error: updateError } = await supabaseClient
    .from('usage_balances')
    .update({ [columns.used]: used + 1 })
    .eq('id', usageRow.id);

  if (updateError) {
    console.warn(`⚠️ Failed to update ${field} usage; proceeding anyway:`, updateError.message);
  }

  const remaining = Math.max(total - (used + 1), 0);

  return {
    tier: 'unknown',
    field,
    remainingCredits: remaining,
    introPeriodActive: false,
    usageBalanceId: usageRow.id,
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
