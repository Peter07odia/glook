/**
 * Native store product configuration.
 *
 * iOS uses App Store in-app purchase product IDs.
 * Android uses Google Play Billing product IDs.
 */

import { BillingPeriod, SubscriptionTierKey } from './subscriptions';

/**
 * iOS App Store In-App Purchase Product IDs (Glook brand)
 * Configure these in App Store Connect > In-App Purchases.
 * Format: com.glook.[product_type].[interval]
 *
 * Legacy SKUs (com.colorsoflife.starter.monthly, com.colorsoflife.creatorpro.monthly,
 * com.colorsoflife.tryonpack, com.colorsoflife.videopack) must be marked
 * "Removed from Sale" in App Store Connect.
 */
export const IOS_PRODUCT_IDS = {
  proMonthly: 'com.glook.pro.monthly',
  proYearly: 'com.glook.pro.yearly',
  tryOnPowerPack: 'com.glook.tryonpack',
  videoPack: 'com.glook.videopack',
} as const;

/**
 * Google Play product IDs.
 */
export const ANDROID_PRODUCT_IDS = {
  proMonthly: 'glook_pro_monthly',
  proYearly: 'glook_pro_yearly',
  tryOnPowerPack: 'tryon_power_pack',
  videoPack: 'video_pack',
} as const;

/**
 * Returns the iOS product ID for a Pro subscription based on billing period.
 * Free tier returns null (no purchase needed).
 */
export function getIOSProductForTier(
  tier: SubscriptionTierKey,
  period: BillingPeriod = 'monthly',
): string | null {
  if (tier === 'free') return null;
  return period === 'yearly' ? IOS_PRODUCT_IDS.proYearly : IOS_PRODUCT_IDS.proMonthly;
}

/**
 * Reverse lookup: given an iOS product ID, return the tier and billing period.
 * Used by server-side receipt validation and client-side restore flows.
 */
export function getTierFromIOSProduct(
  productId: string,
): { tier: SubscriptionTierKey; period: BillingPeriod } | null {
  if (productId === IOS_PRODUCT_IDS.proMonthly) return { tier: 'pro', period: 'monthly' };
  if (productId === IOS_PRODUCT_IDS.proYearly) return { tier: 'pro', period: 'yearly' };
  return null;
}

export interface ProductMetadata {
  iosProductId: string;
  displayName: string;
  priceUsd: number;
  billingPeriod: BillingPeriod | 'one_time';
  credits?: {
    tryOns?: number;
    variations?: number;
    videos?: number;
  };
}

/**
 * Complete iOS product catalog. One subscription tier ("Pro") with two billing options,
 * plus two consumable top-up packs.
 */
export const PRODUCT_CATALOG: Record<string, ProductMetadata> = {
  proMonthly: {
    iosProductId: IOS_PRODUCT_IDS.proMonthly,
    displayName: 'Glook Pro (Monthly)',
    priceUsd: 19.99,
    billingPeriod: 'monthly',
    credits: {
      tryOns: 50,
      variations: 30,
      videos: 2,
    },
  },
  proYearly: {
    iosProductId: IOS_PRODUCT_IDS.proYearly,
    displayName: 'Glook Pro (Yearly)',
    priceUsd: 99.99,
    billingPeriod: 'yearly',
    credits: {
      tryOns: 50,
      variations: 30,
      videos: 2,
    },
  },
  tryOnPowerPack: {
    iosProductId: IOS_PRODUCT_IDS.tryOnPowerPack,
    displayName: 'Try-On Power Pack',
    priceUsd: 8.99,
    billingPeriod: 'one_time',
    credits: {
      tryOns: 25,
    },
  },
  videoPack: {
    iosProductId: IOS_PRODUCT_IDS.videoPack,
    displayName: 'Video Pack',
    priceUsd: 9.99,
    billingPeriod: 'one_time',
    credits: {
      videos: 3,
    },
  },
} as const;
