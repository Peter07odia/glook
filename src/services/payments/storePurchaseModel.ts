import type { ProductOrSubscription } from 'react-native-iap';

import type { BillingPeriod, SubscriptionTierKey } from '@/constants/subscriptions';
import { IOS_PRODUCT_IDS } from '@/constants/storeProducts';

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
  id?: string;
  platform?: string;
  type?: string;
  displayPrice?: string;
  productStatusAndroid?: string | null;
  subscriptionOfferDetailsAndroid?: Array<{ offerToken?: string | null }> | null;
  subscriptionOffers?: Array<Record<string, unknown>> | null;
};

const STORE_CATALOG_UNAVAILABLE_MESSAGE =
  'This Google Play product is not available for purchase from this app build or tester account. Check that the product ID, package name, base plan, country availability, and Play Console tester access are active.';

const IOS_STORE_CATALOG_UNAVAILABLE_MESSAGE =
  'This App Store product is not available for purchase from this app build or tester account. Check that the product ID, bundle ID, subscription group, country availability, and App Store Connect tester access are active.';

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

export function getStoreCatalogUnavailableMessage(): string {
  return STORE_CATALOG_UNAVAILABLE_MESSAGE;
}

export function getStoreCatalogUnavailableMessageForPlatform(platform: StorePlatform): string {
  return platform === 'ios'
    ? IOS_STORE_CATALOG_UNAVAILABLE_MESSAGE
    : STORE_CATALOG_UNAVAILABLE_MESSAGE;
}

export function isStoreCatalogUnavailableError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const normalizedCode = code.toLowerCase().replace(/^e_/, '').replace(/_/g, '-');
  if (normalizedCode === 'item-unavailable') {
    return true;
  }

  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';

  return (
    /requested product is not available for purchase/i.test(message) ||
    message === STORE_CATALOG_UNAVAILABLE_MESSAGE
  );
}

export function describeStoreProductForDiagnostics(
  product: Partial<ProductOrSubscription> | null | undefined,
): Record<string, unknown> | null {
  if (!product) return null;

  const androidProduct = product as unknown as AndroidProductWithOffers;

  return {
    id: androidProduct.id,
    platform: androidProduct.platform,
    type: androidProduct.type,
    displayPrice: androidProduct.displayPrice,
    productStatusAndroid: androidProduct.productStatusAndroid,
    subscriptionOfferDetailsAndroid:
      androidProduct.subscriptionOfferDetailsAndroid?.map((offer) => ({
        basePlanId: 'basePlanId' in offer ? offer.basePlanId : undefined,
        offerId: 'offerId' in offer ? offer.offerId : undefined,
        hasOfferToken: Boolean(offer.offerToken),
      })) ?? null,
    subscriptionOffers:
      androidProduct.subscriptionOffers?.map((offer) => ({
        id: offer.id,
        basePlanIdAndroid: offer.basePlanIdAndroid,
        hasOfferToken: Boolean(offer.offerTokenAndroid ?? offer.offerToken),
      })) ?? null,
  };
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
