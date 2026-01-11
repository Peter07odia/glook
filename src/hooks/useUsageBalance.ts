import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { SUBSCRIPTION_TIERS, SubscriptionTierKey, getTierIntroTryOnCredits } from '../constants/subscriptions';

export interface UsageBalanceData {
  // Credits
  tryOnCreditsTotal: number;
  tryOnCreditsUsed: number;
  tryOnCreditsRemaining: number;
  videoCreditsTotal: number;
  videoCreditsUsed: number;
  videoCreditsRemaining: number;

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

      const subscriptionTier = (profile?.subscription_tier ?? 'free') as SubscriptionTierKey;
      const introPeriodExpiresAt = profile?.intro_period_expires_at;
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

      // Calculate credits (use usage_balances if exists, otherwise tier defaults)
      const tryOnCreditsTotal = usageBalance?.tryon_credits_total && usageBalance.tryon_credits_total > 0
        ? usageBalance.tryon_credits_total
        : getTierIntroTryOnCredits(subscriptionTier, isIntroPeriod);

      const tryOnCreditsUsed = usageBalance?.tryon_credits_used ?? 0;
      const tryOnCreditsRemaining = Math.max(tryOnCreditsTotal - tryOnCreditsUsed, 0);

      const videoCreditsTotal = usageBalance?.video_credits_total && usageBalance.video_credits_total > 0
        ? usageBalance.video_credits_total
        : tierConfig.monthlyVideoCredits;

      const videoCreditsUsed = usageBalance?.video_credits_used ?? 0;
      const videoCreditsRemaining = Math.max(videoCreditsTotal - videoCreditsUsed, 0);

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
      const periodEnd = usageBalance?.period_end
        ? new Date(usageBalance.period_end)
        : null;

      setData({
        tryOnCreditsTotal,
        tryOnCreditsUsed,
        tryOnCreditsRemaining,
        videoCreditsTotal,
        videoCreditsUsed,
        videoCreditsRemaining,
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
