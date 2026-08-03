import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import {
  INTERNAL_TEST_CREDIT_DISPLAY_TOTAL,
  SUBSCRIPTION_TIERS,
  SubscriptionTierKey,
  getTierIntroTryOnCredits,
} from '../constants/subscriptions';
import { internalTestEntitlementService } from '../services/internalTestEntitlementService';

export interface UsageBalanceData {
  // Credits
  tryOnCreditsTotal: number;
  tryOnCreditsUsed: number;
  tryOnCreditsRemaining: number;
  videoCreditsTotal: number;
  videoCreditsUsed: number;
  videoCreditsRemaining: number;
  variationCreditsTotal: number;
  variationCreditsUsed: number;
  variationCreditsRemaining: number;

  // Metadata
  subscriptionTier: SubscriptionTierKey;
  usagePercent: number;
  periodEnd: Date | null;
  isIntroPeriod: boolean;

  // Status indicators
  status: 'healthy' | 'warning' | 'critical' | 'exhausted';
  statusColor: string;
}

export interface UseUsageBalanceReturn {
  data: UsageBalanceData | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * Hook for tracking user credit usage and subscription status.
 *
 * Features:
 * - Fetches current month's usage_balances record
 * - Calculates remaining credits and usage percentage
 * - Provides status indicators (healthy/warning/critical/exhausted)
 * - Auto-refreshes on auth state change
 *
 * @example
 * const { data, loading, refresh } = useUsageBalance();
 *
 * // Display in UI
 * if (data) {
 *   console.log(`${data.tryOnCreditsRemaining}/${data.tryOnCreditsTotal} try-ons`);
 *   console.log(`Status: ${data.status}`); // 'healthy' | 'warning' | 'critical' | 'exhausted'
 * }
 *
 * // Refresh after try-on
 * await virtualTryOnService.createTryOn(...);
 * await refresh();
 */
export function useUsageBalance(): UseUsageBalanceReturn {
  const { user: authUser, isAuthenticated } = useAuth();
  const [data, setData] = useState<UsageBalanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUsageBalance = useCallback(async () => {
    // Reset state if not authenticated
    if (!isAuthenticated || !authUser?.id) {
      setData(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Fetch user profile for subscription tier and intro period
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('subscription_tier, intro_period_expires_at')
        .eq('id', authUser.id)
        .maybeSingle();

      if (profileError) {
        throw new Error(`Profile fetch failed: ${profileError.message}`);
      }

      const profileRow = profile as {
        subscription_tier?: string | null;
        intro_period_expires_at?: string | null;
      } | null;

      const hasUnlimitedAccess = await internalTestEntitlementService
        .hasUnlimitedGenerationAccess(authUser.id);
      const subscriptionTier: SubscriptionTierKey =
        hasUnlimitedAccess || profileRow?.subscription_tier === 'pro' ? 'pro' : 'free';
      const introPeriodExpiresAt = profileRow?.intro_period_expires_at;
      const isIntroPeriod = introPeriodExpiresAt
        ? new Date(introPeriodExpiresAt) > new Date()
        : false;

      const tierConfig = SUBSCRIPTION_TIERS[subscriptionTier];

      // Fetch current month's usage balance
      const nowIso = new Date().toISOString();
      const { data: usageBalance, error: usageError } = await supabase
        .from('usage_balances')
        .select('*')
        .eq('user_id', authUser.id)
        .lte('period_start', nowIso)
        .gt('period_end', nowIso)
        .maybeSingle();

      if (usageError) {
        console.warn('Usage balance fetch error:', usageError);
        // Don't throw - user may not have usage_balances record yet
      }

      const usageRow = usageBalance as {
        tryon_credits_total?: number | null;
        tryon_credits_used?: number | null;
        video_credits_total?: number | null;
        video_credits_used?: number | null;
        variation_credits_total?: number | null;
        variation_credits_used?: number | null;
        period_end?: string | null;
      } | null;

      // Calculate credits (use usage_balances if exists, otherwise tier defaults)
      const tryOnCreditsTotal = hasUnlimitedAccess
        ? INTERNAL_TEST_CREDIT_DISPLAY_TOTAL
        : usageRow?.tryon_credits_total && usageRow.tryon_credits_total > 0
        ? usageRow.tryon_credits_total
        : getTierIntroTryOnCredits(subscriptionTier, isIntroPeriod);

      const tryOnCreditsUsed = hasUnlimitedAccess ? 0 : usageRow?.tryon_credits_used ?? 0;
      const tryOnCreditsRemaining = Math.max(tryOnCreditsTotal - tryOnCreditsUsed, 0);

      const videoCreditsTotal = hasUnlimitedAccess
        ? INTERNAL_TEST_CREDIT_DISPLAY_TOTAL
        : usageRow?.video_credits_total && usageRow.video_credits_total > 0
        ? usageRow.video_credits_total
        : tierConfig.monthlyVideoCredits;

      const videoCreditsUsed = hasUnlimitedAccess ? 0 : usageRow?.video_credits_used ?? 0;
      const videoCreditsRemaining = Math.max(videoCreditsTotal - videoCreditsUsed, 0);

      const variationCreditsTotal = hasUnlimitedAccess
        ? INTERNAL_TEST_CREDIT_DISPLAY_TOTAL
        : typeof usageRow?.variation_credits_total === 'number'
        ? usageRow.variation_credits_total
        : tierConfig.monthlyVariationCredits;

      const variationCreditsUsed = hasUnlimitedAccess ? 0 : usageRow?.variation_credits_used ?? 0;
      const variationCreditsRemaining = Math.max(variationCreditsTotal - variationCreditsUsed, 0);

      // Calculate usage percentage (0-1)
      const usagePercent = tryOnCreditsTotal > 0
        ? tryOnCreditsUsed / tryOnCreditsTotal
        : 0;

      // Determine status and color
      let status: UsageBalanceData['status'];
      let statusColor: string;

      if (tryOnCreditsRemaining === 0) {
        status = 'exhausted';
        statusColor = '#FF3B30'; // colors.error (red)
      } else if (usagePercent >= 0.8) {
        status = 'critical';
        statusColor = '#FF6F61'; // colors.secondary (orange/red)
      } else if (usagePercent >= 0.5) {
        status = 'warning';
        statusColor = '#FFD700'; // Gold/yellow
      } else {
        status = 'healthy';
        statusColor = '#34C759'; // colors.success (green)
      }

      // Parse period end date
      const periodEnd = usageRow?.period_end
        ? new Date(usageRow.period_end)
        : null;

      setData({
        tryOnCreditsTotal,
        tryOnCreditsUsed,
        tryOnCreditsRemaining,
        videoCreditsTotal,
        videoCreditsUsed,
        videoCreditsRemaining,
        variationCreditsTotal,
        variationCreditsUsed,
        variationCreditsRemaining,
        subscriptionTier,
        usagePercent,
        periodEnd,
        isIntroPeriod,
        status,
        statusColor,
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch usage balance';
      console.error('useUsageBalance error:', errorMessage);
      setError(errorMessage);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [authUser?.id, isAuthenticated]);

  // Auto-fetch on mount and when auth changes
  useEffect(() => {
    fetchUsageBalance();
  }, [fetchUsageBalance]);

  return {
    data,
    loading,
    error,
    refresh: fetchUsageBalance,
  };
}
