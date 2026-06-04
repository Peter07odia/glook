/**
 * Product and Price Configuration
 *
 * iOS uses Apple IAP (com.glook.* product IDs).
 * Stripe IDs and Android IDs are retained for the existing Android purchase flow
 * but the iOS-only Pro plan migration (May 2026) does not touch them.
 */

import { BillingPeriod, SubscriptionTierKey } from './subscriptions';

/**
 * Stripe Product IDs (Android purchase flow — unchanged)
 * Note: these still reference legacy Starter/Creator Pro products.
 * They will be replaced when the Android/Stripe pricing migration is done in a follow-up.
 */
export const STRIPE_PRODUCTS = {
  starterLegacy: 'prod_TJes4XwNE8Rkex',
  creatorProLegacy: 'prod_TJesfW9zeQGzoh',
  tryOnPowerPack: 'prod_TJesZBpBSk1m35',
  videoPack: 'prod_TJesnQsZQQ58GJ',
} as const;

/**
 * Stripe Price IDs (Android purchase flow — unchanged)
 */
export const STRIPE_PRICES = {
  starterLegacy: 'price_1SN1ZMGzrVqCzfPa8OEsqSZe',
  creatorProLegacy: 'price_1SN1ZTGzrVqCzfPaTTvdUJzx',
  tryOnPowerPack: 'price_1SN1afGzrVqCzfPa1IeGYhSf',
  videoPack: 'price_1SN1azGzrVqCzfPaytPp5Sp4',
} as const;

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
 * Google Play In-App Purchase Product IDs (Android flow — unchanged)
 */
export const ANDROID_PRODUCT_IDS = {
  starterLegacy: 'starter_monthly',
  creatorProLegacy: 'creator_pro_monthly',
  tryOnPowerPack: 'tryon_power_pack',
  videoPack: 'video_pack',
} as const;

/**
 * Returns the iOS product ID for a Pro subscription based on billing period.
 * Free tier returns null (no purchase needed).
 */
export function getIOSProductForTier(
  tier: SubscriptionTierKey,
  period: BillingPeriod = 'monthly'
): string | null {
  if (tier === 'free') return null;
  return period === 'yearly' ? IOS_PRODUCT_IDS.proYearly : IOS_PRODUCT_IDS.proMonthly;
}

/**
 * Reverse lookup: given an iOS product ID, return the tier and billing period.
 * Used by server-side receipt validation and client-side restore flows.
 */
export function getTierFromIOSProduct(
  productId: string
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
