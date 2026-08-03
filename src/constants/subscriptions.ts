export type SubscriptionTierKey = 'free' | 'pro';
export type BillingPeriod = 'monthly' | 'yearly';

export interface TierAllowance {
  monthlyTryOnCredits: number;
  monthlyVariationCredits: number;
  monthlyVideoCredits: number;
  hourlyTryOnThrottle: number;
  dailyTryOnCap?: number;
  storageLimit?: number | 'unlimited';
  includesVideos: boolean;
}

export interface TierConfig extends TierAllowance {
  name: string;
  priceMonthlyUsd: number;
  priceYearlyUsd: number;
  yearlyEffectiveMonthlyUsd: number;
  yearlyDiscountPercent: number;
  perks: string[];
  fairUseCopy: string;
}

export const INTRO_PERIOD_MONTHS = 1;
export const FREE_TRYON_INTRO_CREDITS = 10;
export const FREE_TRYON_STANDARD_CREDITS = 5;
export const FREE_DAILY_PACE_CAP = 10;

export const INTERNAL_TEST_CREDIT_DISPLAY_TOTAL = 999_999;

export const PRO_MONTHLY_PRICE_USD = 19.99;
export const PRO_YEARLY_PRICE_USD = 99.99;
export const PRO_YEARLY_EFFECTIVE_MONTHLY_USD = 8.33;
export const PRO_YEARLY_DISCOUNT_PERCENT = 58;

export const SUBSCRIPTION_TIERS: Record<SubscriptionTierKey, TierConfig> = {
  free: {
    name: 'Free',
    priceMonthlyUsd: 0,
    priceYearlyUsd: 0,
    yearlyEffectiveMonthlyUsd: 0,
    yearlyDiscountPercent: 0,
    monthlyTryOnCredits: FREE_TRYON_STANDARD_CREDITS,
    monthlyVariationCredits: 0,
    monthlyVideoCredits: 0,
    hourlyTryOnThrottle: FREE_DAILY_PACE_CAP,
    dailyTryOnCap: FREE_DAILY_PACE_CAP,
    storageLimit: 5,
    includesVideos: false,
    perks: [
      'Standard-resolution stills with watermark',
      'Community support',
      'Queue-based processing',
    ],
    fairUseCopy: 'Limited to 5 try-ons per month after intro period; 10 per day pace cap to manage demand.',
  },
  pro: {
    name: 'Glook Pro',
    priceMonthlyUsd: PRO_MONTHLY_PRICE_USD,
    priceYearlyUsd: PRO_YEARLY_PRICE_USD,
    yearlyEffectiveMonthlyUsd: PRO_YEARLY_EFFECTIVE_MONTHLY_USD,
    yearlyDiscountPercent: PRO_YEARLY_DISCOUNT_PERCENT,
    monthlyTryOnCredits: 50,
    monthlyVariationCredits: 30,
    monthlyVideoCredits: 2,
    hourlyTryOnThrottle: 20,
    storageLimit: 'unlimited',
    includesVideos: true,
    perks: [
      'High-resolution stills, watermark-free',
      'AI pose, scene, and color variations',
      'Bring-to-life AI videos',
      'Priority rendering queue',
      'Email + chat support',
    ],
    fairUseCopy: 'Generous monthly allotment for daily creators; soft throttle of 20 try-ons per hour to prevent automated abuse. Need more? Grab a Power Pack or Video Pack any time.',
  },
};

export const ADD_ON_PRODUCTS = {
  tryOnPowerPack: {
    sku: 'addon_tryon_25',
    name: 'Try-On Power Pack',
    priceUsd: 8.99,
    tryOnCredits: 25,
  },
  videoPack: {
    sku: 'addon_video_3',
    name: 'Video Pack',
    priceUsd: 9.99,
    videoCredits: 3,
  },
} as const;

export function getTierIntroTryOnCredits(tier: SubscriptionTierKey, isIntroPeriod: boolean): number {
  if (tier === 'free') {
    return isIntroPeriod ? FREE_TRYON_INTRO_CREDITS : FREE_TRYON_STANDARD_CREDITS;
  }
  return SUBSCRIPTION_TIERS[tier].monthlyTryOnCredits;
}

export function getTierVideoCredits(tier: SubscriptionTierKey): number {
  return SUBSCRIPTION_TIERS[tier].monthlyVideoCredits;
}

export function getTierVariationCredits(tier: SubscriptionTierKey): number {
  return SUBSCRIPTION_TIERS[tier].monthlyVariationCredits;
}

export function getTierPriceForBillingPeriod(tier: SubscriptionTierKey, period: BillingPeriod): number {
  const config = SUBSCRIPTION_TIERS[tier];
  return period === 'yearly' ? config.priceYearlyUsd : config.priceMonthlyUsd;
}
