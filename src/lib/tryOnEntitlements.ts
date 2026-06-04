import type { SubscriptionTierKey } from '../constants/subscriptions';

export interface VariationAccessInput {
  subscriptionTier: SubscriptionTierKey;
  variationCreditsTotal?: number;
  variationCreditsUsed?: number;
}

export type VariationAccess =
  | { allowed: true }
  | { allowed: false; title: string; message: string };

export function getVariationAccess(input: VariationAccessInput): VariationAccess {
  if (input.subscriptionTier !== 'pro') {
    return {
      allowed: false,
      title: 'Glook Pro required',
      message: 'Upgrade to Glook Pro to change scene, pose, or color.',
    };
  }

  if (
    typeof input.variationCreditsTotal === 'number' &&
    typeof input.variationCreditsUsed === 'number' &&
    input.variationCreditsTotal > 0 &&
    input.variationCreditsUsed >= input.variationCreditsTotal
  ) {
    return {
      allowed: false,
      title: 'No variation credits left',
      message: 'You have used all of your pose, scene, and color variations for this billing period.',
    };
  }

  return { allowed: true };
}
