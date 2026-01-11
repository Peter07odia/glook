/**
 * Subscription Management Service
 *
 * Handles subscription tier changes, cancellations, and billing using Stripe MCP.
 * This service coordinates between the app, Supabase, and Stripe for subscription operations.
 */

import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/lib/store/userStore';
import { STRIPE_PRICES, type SubscriptionTierKey } from '@/constants/stripeProducts';

export interface BillingHistoryItem {
  id: string;
  amount: number;
  currency: string;
  status: string;
  created: number;
  description?: string;
  receipt_url?: string;
}

export interface SubscriptionDetails {
  tier: SubscriptionTierKey;
  status: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  stripeSubscriptionId?: string;
  stripeCustomerId?: string;
}

/**
 * Get current subscription details from Stripe (source of truth)
 */
export async function getCurrentSubscription(): Promise<SubscriptionDetails | null> {
  try {
    const user = useUserStore.getState().user;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Call check-subscription-status Edge Function
    const { data, error } = await supabase.functions.invoke('check-subscription-status', {
      body: { userId: user.id, forceSync: false },
    });

    if (error) {
      console.error('Error fetching subscription status:', error);
      throw error;
    }

    if (!data?.subscription) {
      return null;
    }

    return {
      tier: data.subscription.tier,
      status: data.subscription.status,
      currentPeriodStart: data.subscription.currentPeriodStart || new Date().toISOString(),
      currentPeriodEnd: data.subscription.currentPeriodEnd || new Date().toISOString(),
      cancelAtPeriodEnd: data.subscription.cancelAtPeriodEnd || false,
      stripeSubscriptionId: data.subscription.stripeSubscriptionId,
      stripeCustomerId: data.subscription.stripeCustomerId,
    };
  } catch (error) {
    console.error('Failed to get subscription details:', error);
    throw error;
  }
}

/**
 * Change subscription tier (upgrade or downgrade)
 * Uses Stripe MCP update_subscription tool
 */
export async function changeSubscriptionTier(
  newTier: 'starter' | 'creator_pro'
): Promise<{ success: boolean; message: string }> {
  try {
    const user = useUserStore.getState().user;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Get current subscription details
    const currentSub = await getCurrentSubscription();
    if (!currentSub?.stripeSubscriptionId) {
      throw new Error('No active subscription found');
    }

    // Get the new price ID
    const newPriceId = STRIPE_PRICES[newTier === 'starter' ? 'starter' : 'creatorPro'];

    // Call update-subscription-tier Edge Function
    const { data, error } = await supabase.functions.invoke('update-subscription-tier', {
      body: {
        userId: user.id,
        subscriptionId: currentSub.stripeSubscriptionId,
        newPriceId,
        newTier,
      },
    });

    if (error) {
      console.error('Error changing subscription tier:', error);
      throw error;
    }

    // Refresh user profile to get updated tier
    await useUserStore.getState().refreshProfile();

    return {
      success: true,
      message: `Successfully ${newTier === 'creator_pro' ? 'upgraded' : 'changed'} to ${newTier === 'starter' ? 'Starter' : 'Creator Pro'} plan`,
    };
  } catch (error) {
    console.error('Failed to change subscription tier:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to change subscription',
    };
  }
}

/**
 * Cancel subscription (will remain active until end of billing period)
 * Uses Stripe MCP cancel_subscription tool
 */
export async function cancelSubscription(): Promise<{ success: boolean; message: string }> {
  try {
    const user = useUserStore.getState().user;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Get current subscription details
    const currentSub = await getCurrentSubscription();
    if (!currentSub?.stripeSubscriptionId) {
      throw new Error('No active subscription found');
    }

    // Call cancel-subscription Edge Function
    const { data, error } = await supabase.functions.invoke('cancel-subscription', {
      body: {
        userId: user.id,
        subscriptionId: currentSub.stripeSubscriptionId,
      },
    });

    if (error) {
      console.error('Error canceling subscription:', error);
      throw error;
    }

    // Refresh user profile
    await useUserStore.getState().refreshProfile();

    const endDate = new Date(currentSub.currentPeriodEnd).toLocaleDateString();
    return {
      success: true,
      message: `Subscription canceled. You'll have access until ${endDate}`,
    };
  } catch (error) {
    console.error('Failed to cancel subscription:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to cancel subscription',
    };
  }
}

/**
 * Reactivate a canceled subscription (before period end)
 */
export async function reactivateSubscription(): Promise<{ success: boolean; message: string }> {
  try {
    const user = useUserStore.getState().user;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Get current subscription details
    const currentSub = await getCurrentSubscription();
    if (!currentSub?.stripeSubscriptionId) {
      throw new Error('No subscription found');
    }

    if (!currentSub.cancelAtPeriodEnd) {
      return {
        success: false,
        message: 'Subscription is not scheduled for cancellation',
      };
    }

    // Call reactivate-subscription Edge Function
    const { data, error } = await supabase.functions.invoke('reactivate-subscription', {
      body: {
        userId: user.id,
        subscriptionId: currentSub.stripeSubscriptionId,
      },
    });

    if (error) {
      console.error('Error reactivating subscription:', error);
      throw error;
    }

    // Refresh user profile
    await useUserStore.getState().refreshProfile();

    return {
      success: true,
      message: 'Subscription reactivated successfully',
    };
  } catch (error) {
    console.error('Failed to reactivate subscription:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to reactivate subscription',
    };
  }
}

/**
 * Get billing history using Stripe MCP list_payment_intents
 */
export async function getBillingHistory(limit: number = 10): Promise<BillingHistoryItem[]> {
  try {
    const user = useUserStore.getState().user;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Get user's Stripe customer ID
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('stripe_customer_id')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.stripe_customer_id) {
      console.warn('No Stripe customer ID found');
      return [];
    }

    // Call get-billing-history Edge Function
    const { data, error } = await supabase.functions.invoke('get-billing-history', {
      body: {
        customerId: profile.stripe_customer_id,
        limit,
      },
    });

    if (error) {
      console.error('Error fetching billing history:', error);
      throw error;
    }

    return data?.history || [];
  } catch (error) {
    console.error('Failed to get billing history:', error);
    return [];
  }
}

/**
 * Get upcoming invoice details
 */
export async function getUpcomingInvoice(): Promise<{
  amount: number;
  currency: string;
  periodStart: string;
  periodEnd: string;
} | null> {
  try {
    const user = useUserStore.getState().user;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const currentSub = await getCurrentSubscription();
    if (!currentSub?.stripeCustomerId) {
      return null;
    }

    // Call get-upcoming-invoice Edge Function
    const { data, error } = await supabase.functions.invoke('get-upcoming-invoice', {
      body: {
        customerId: currentSub.stripeCustomerId,
      },
    });

    if (error) {
      console.error('Error fetching upcoming invoice:', error);
      return null;
    }

    return data?.invoice || null;
  } catch (error) {
    console.error('Failed to get upcoming invoice:', error);
    return null;
  }
}
