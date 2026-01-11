export type SubscriptionTierKey = 'free' | 'starter' | 'creator_pro';

export interface TierAllowance {
  monthlyTryOnCredits: number;
  monthlyVideoCredits: number;
  hourlyTryOnThrottle: number;
  dailyTryOnCap?: number;
  storageLimit?: number | 'unlimited';
  includesVideos: boolean;
}

export interface TierConfig extends TierAllowance {
  name: string;
  priceMonthlyUsd: number;
  perks: string[];
  fairUseCopy: string;
}

export const INTRO_PERIOD_MONTHS = 1;
export const FREE_TRYON_INTRO_CREDITS = 10;
export const FREE_TRYON_STANDARD_CREDITS = 5;
export const FREE_DAILY_PACE_CAP = 10; // Updated from 3 to 10 try-ons per day

export const SUBSCRIPTION_TIERS: Record<SubscriptionTierKey, TierConfig> = {
  free: {
    name: 'Free',
    priceMonthlyUsd: 0,
    monthlyTryOnCredits: FREE_TRYON_STANDARD_CREDITS,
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
    fairUseCopy: 'Limited to 5 try-ons per month after intro period; 3 per day pace cap to manage demand.',
  },
  starter: {
    name: 'Starter',
    priceMonthlyUsd: 12,
    monthlyTryOnCredits: 60,
    monthlyVideoCredits: 2,
    hourlyTryOnThrottle: 10,
    storageLimit: 25,
    includesVideos: true,
    perks: [
      'High-resolution stills without watermark',
      'Priority queue over Free tier',
      'Email support',
    ],
    fairUseCopy: 'Soft throttle of 10 try-ons per hour to prevent automated abuse; generous monthly allotment for hobbyists.',
  },
  creator_pro: {
    name: 'Creator Pro',
    priceMonthlyUsd: 29,
    monthlyTryOnCredits: 200,
    monthlyVideoCredits: 10,
    hourlyTryOnThrottle: 20,
    storageLimit: 'unlimited',
    includesVideos: true,
    perks: [
      'Priority rendering and advanced editing',
      'Watermark-free downloads & analytics',
      'Chat support with faster response times',
    ],
    fairUseCopy: 'Fair-use guard triggers manual review beyond 250 try-ons/month; 20 per hour soft limit to curb automation.',
  },
};

export const ADD_ON_PRODUCTS = {
  tryOnPowerPack: {
    sku: 'addon_tryon_100',
    name: 'Try-On Power Pack',
    priceUsd: 9,
    tryOnCredits: 100,
  },
  videoPack: {
    sku: 'addon_video_5',
    name: 'Video Pack',
    priceUsd: 6,
    videoCredits: 5,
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

