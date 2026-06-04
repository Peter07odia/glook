import type { ProductOrSubscription } from 'react-native-iap';

import type { BillingPeriod, SubscriptionTierKey } from '@/constants/subscriptions';
import { IOS_PRODUCT_IDS } from '@/constants/stripeProducts';

export type StorePlatform = 'ios' | 'android';
export type StoreProductType = 'subs' | 'in-app';
export type StoreAddOnProductKey = 'tryOnPowerPack' | 'videoPack';

export const ANDROID_STORE_PRODUCT_IDS = {
  proMonthly: 'glook_pro_monthly',
  proYearly: 'glook_pro_yearly',
  tryOnPowerPack: 'tryon_power_pack',
  videoPack: 'video_pack',
} as const;

export const IOS_SUBSCRIPTION_SKUS = [
  IOS_PRODUCT_IDS.proMonthly,
  IOS_PRODUCT_IDS.proYearly,
] as const;

export const ANDROID_SUBSCRIPTION_SKUS = [
  ANDROID_STORE_PRODUCT_IDS.proMonthly,
  ANDROID_STORE_PRODUCT_IDS.proYearly,
] as const;

export const IOS_ADD_ON_SKUS = [
  IOS_PRODUCT_IDS.tryOnPowerPack,
  IOS_PRODUCT_IDS.videoPack,
] as const;

export const ANDROID_ADD_ON_SKUS = [
  ANDROID_STORE_PRODUCT_IDS.tryOnPowerPack,
  ANDROID_STORE_PRODUCT_IDS.videoPack,
] as const;

type StorePurchaseRequest = Parameters<typeof import('react-native-iap').requestPurchase>[0];

type AndroidProductWithOffers = Omit<Partial<ProductOrSubscription>, 'subscriptionOffers'> & {
  subscriptionOfferDetailsAndroid?: Array<{ offerToken?: string | null }> | null;
  subscriptionOffers?: Array<Record<string, unknown>> | null;
};

export function getSubscriptionSkus(platform: StorePlatform): string[] {
  return platform === 'android'
    ? [...ANDROID_SUBSCRIPTION_SKUS]
    : [...IOS_SUBSCRIPTION_SKUS];
}

export function getAddOnSkus(platform: StorePlatform): string[] {
  return platform === 'android' ? [...ANDROID_ADD_ON_SKUS] : [...IOS_ADD_ON_SKUS];
}

export function getStoreProductIdForTier(
  platform: StorePlatform,
  tier: SubscriptionTierKey,
  period: BillingPeriod = 'monthly',
): string | null {
  if (tier === 'free') return null;

  if (platform === 'android') {
    return period === 'yearly'
      ? ANDROID_STORE_PRODUCT_IDS.proYearly
      : ANDROID_STORE_PRODUCT_IDS.proMonthly;
  }

  return period === 'yearly' ? IOS_PRODUCT_IDS.proYearly : IOS_PRODUCT_IDS.proMonthly;
}

export function getStoreAddOnProductId(
  platform: StorePlatform,
  addOn: StoreAddOnProductKey,
): string {
  if (platform === 'android') {
    return ANDROID_STORE_PRODUCT_IDS[addOn];
  }

  return IOS_PRODUCT_IDS[addOn];
}

export function getTierFromStoreProductId(productId: string): SubscriptionTierKey | null {
  if (
    productId === IOS_PRODUCT_IDS.proMonthly ||
    productId === IOS_PRODUCT_IDS.proYearly ||
    productId === ANDROID_STORE_PRODUCT_IDS.proMonthly ||
    productId === ANDROID_STORE_PRODUCT_IDS.proYearly
  ) {
    return 'pro';
  }

  return null;
}

export function getBillingPeriodFromStoreProductId(
  productId: string,
): BillingPeriod | null {
  if (
    productId === IOS_PRODUCT_IDS.proMonthly ||
    productId === ANDROID_STORE_PRODUCT_IDS.proMonthly
  ) {
    return 'monthly';
  }

  if (
    productId === IOS_PRODUCT_IDS.proYearly ||
    productId === ANDROID_STORE_PRODUCT_IDS.proYearly
  ) {
    return 'yearly';
  }

  return null;
}

export function isConsumableStoreProductId(productId: string): boolean {
  return (
    productId === IOS_PRODUCT_IDS.tryOnPowerPack ||
    productId === IOS_PRODUCT_IDS.videoPack ||
    productId === ANDROID_STORE_PRODUCT_IDS.tryOnPowerPack ||
    productId === ANDROID_STORE_PRODUCT_IDS.videoPack
  );
}

function getAndroidSubscriptionOfferToken(product: AndroidProductWithOffers): string | null {
  const standardizedOffer = product.subscriptionOffers?.find(
    (offer) => offer.offerTokenAndroid || offer.offerToken,
  );
  if (standardizedOffer) {
    return String(standardizedOffer.offerTokenAndroid ?? standardizedOffer.offerToken);
  }

  const legacyOffer = product.subscriptionOfferDetailsAndroid?.find(
    (offer) => offer.offerToken,
  );
  return legacyOffer?.offerToken ?? null;
}

export function buildStorePurchaseRequest({
  platform,
  productId,
  productType,
  userId,
  product,
}: {
  platform: StorePlatform;
  productId: string;
  productType: StoreProductType;
  userId: string;
  product?: Partial<ProductOrSubscription>;
}): StorePurchaseRequest {
  if (platform === 'ios') {
    return {
      type: productType,
      request: {
        apple: {
          sku: productId,
          appAccountToken: userId,
        },
      },
    } as StorePurchaseRequest;
  }

  if (productType === 'subs') {
    const offerToken = getAndroidSubscriptionOfferToken(
      (product ?? {}) as unknown as AndroidProductWithOffers,
    );

    if (!offerToken) {
      throw new Error('Google Play subscription offer token is required before purchase.');
    }

    return {
      type: 'subs',
      request: {
        google: {
          skus: [productId],
          obfuscatedAccountId: userId,
          subscriptionOffers: [
            {
              sku: productId,
              offerToken,
            },
          ],
        },
      },
    } as StorePurchaseRequest;
  }

  return {
    type: 'in-app',
    request: {
      google: {
        skus: [productId],
        obfuscatedAccountId: userId,
      },
    },
  } as StorePurchaseRequest;
}
