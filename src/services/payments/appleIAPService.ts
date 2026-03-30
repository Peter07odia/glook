import { Linking, NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import type { ProductOrSubscription, Purchase } from 'react-native-iap';

import { IOS_PRODUCT_IDS } from '@/constants/stripeProducts';
import type { SubscriptionTierKey } from '@/constants/subscriptions';
import { supabase } from '@/lib/supabase';

type ReactNativeIAPModule = typeof import('react-native-iap');
type LoadedIAPModule = Pick<
  ReactNativeIAPModule,
  | 'purchaseUpdatedListener'
  | 'purchaseErrorListener'
  | 'initConnection'
  | 'endConnection'
  | 'fetchProducts'
  | 'requestPurchase'
  | 'finishTransaction'
  | 'getAvailablePurchases'
  | 'getActiveSubscriptions'
  | 'deepLinkToSubscriptions'
>;

const SUBSCRIPTION_SKUS = [
  IOS_PRODUCT_IDS.starter,
  IOS_PRODUCT_IDS.creatorPro,
];

const ADD_ON_SKUS = [
  IOS_PRODUCT_IDS.tryOnPowerPack,
  IOS_PRODUCT_IDS.videoPack,
];

let connectionInitialized = false;
let iapModulePromise: Promise<LoadedIAPModule | null> | null = null;
let didLogLoadFailure = false;

export const IAP_UNAVAILABLE_MESSAGE =
  'Apple in-app purchases are unavailable in this build. Rebuild the app to enable them.';

function createIAPUnavailableError(): Error {
  return new Error(IAP_UNAVAILABLE_MESSAGE);
}

function logIAPLoadFailure(error: unknown): void {
  if (didLogLoadFailure) return;
  didLogLoadFailure = true;

  console.warn(
    'Apple IAP runtime is unavailable. Falling back until the native app is rebuilt.',
    error,
  );
}

function hasNitroModulesSupport(): boolean {
  if (Platform.OS !== 'ios') {
    return false;
  }

  if ((globalThis as { NitroModulesProxy?: unknown }).NitroModulesProxy) {
    return true;
  }

  try {
    if (typeof TurboModuleRegistry?.get === 'function') {
      const turboModule = TurboModuleRegistry.get('NitroModules');
      if (turboModule) {
        return true;
      }
    }
  } catch {
    // Ignore detection errors and fall back to NativeModules below.
  }

  return Boolean(
    (NativeModules as Record<string, unknown> | undefined)?.NitroModules,
  );
}

function normalizeIAPModule(moduleValue: unknown): LoadedIAPModule | null {
  if (!moduleValue || typeof moduleValue !== 'object') {
    return null;
  }

  const namespace =
    'default' in moduleValue &&
    moduleValue.default &&
    typeof moduleValue.default === 'object'
      ? {
          ...(moduleValue.default as Record<string, unknown>),
          ...(moduleValue as Record<string, unknown>),
        }
      : (moduleValue as Record<string, unknown>);

  const requiredExports = [
    'purchaseUpdatedListener',
    'purchaseErrorListener',
    'initConnection',
    'endConnection',
    'fetchProducts',
    'requestPurchase',
    'finishTransaction',
    'getAvailablePurchases',
    'getActiveSubscriptions',
    'deepLinkToSubscriptions',
  ] as const;

  const missingExports = requiredExports.filter(
    (key) => typeof namespace[key] !== 'function',
  );

  if (missingExports.length > 0) {
    throw new Error(
      `react-native-iap loaded without expected exports: ${missingExports.join(', ')}`,
    );
  }

  return namespace as unknown as LoadedIAPModule;
}

async function loadIAPModule(): Promise<LoadedIAPModule | null> {
  if (Platform.OS !== 'ios') return null;

  if (!iapModulePromise) {
    iapModulePromise = Promise.resolve().then(() => {
      if (!hasNitroModulesSupport()) {
        logIAPLoadFailure(
          new Error(
            'NitroModules native bridge is unavailable in this iOS build.',
          ),
        );
        return null;
      }

      try {
        // Use require here because Metro resolves CommonJS module namespaces
        // more reliably than dynamic import() in the current native runtime.
        const iapModule = require('react-native-iap');
        return normalizeIAPModule(iapModule);
      } catch (error) {
        logIAPLoadFailure(error);
        return null;
      }
    });
  }

  return iapModulePromise;
}

export async function isIAPAvailable(): Promise<boolean> {
  return (await loadIAPModule()) !== null;
}

export async function addPurchaseListeners(callbacks: {
  onPurchaseUpdated: (purchase: Purchase) => void | Promise<void>;
  onPurchaseError: (error: { code?: string; message?: string }) => void;
}): Promise<{ remove: () => void } | null> {
  const iap = await loadIAPModule();
  if (!iap) return null;

  const purchaseUpdate = iap.purchaseUpdatedListener(
    callbacks.onPurchaseUpdated,
  );
  const purchaseError = iap.purchaseErrorListener(callbacks.onPurchaseError);

  return {
    remove() {
      purchaseUpdate.remove();
      purchaseError.remove();
    },
  };
}

export async function initializeIAP(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  if (connectionInitialized) return true;

  try {
    const iap = await loadIAPModule();
    if (!iap) return false;

    await iap.initConnection();
    connectionInitialized = true;
    return true;
  } catch (error) {
    console.error('Failed to initialize IAP connection:', error);
    return false;
  }
}

export async function cleanupIAP(): Promise<void> {
  if (!connectionInitialized) return;
  try {
    const iap = await loadIAPModule();
    if (!iap) return;

    await iap.endConnection();
    connectionInitialized = false;
  } catch (error) {
    console.error('Failed to cleanup IAP connection:', error);
  }
}

export async function fetchSubscriptionProducts(): Promise<ProductOrSubscription[]> {
  try {
    const connected = await initializeIAP();
    if (!connected) return [];

    const iap = await loadIAPModule();
    if (!iap) return [];

    const products = await iap.fetchProducts({
      skus: SUBSCRIPTION_SKUS,
      type: 'subs',
    });
    return products as ProductOrSubscription[];
  } catch (error) {
    console.error('Failed to fetch subscription products:', error);
    return [];
  }
}

export async function fetchAddOnProducts(): Promise<ProductOrSubscription[]> {
  try {
    const connected = await initializeIAP();
    if (!connected) return [];

    const iap = await loadIAPModule();
    if (!iap) return [];

    const products = await iap.fetchProducts({
      skus: ADD_ON_SKUS,
      type: 'in-app',
    });
    return products as ProductOrSubscription[];
  } catch (error) {
    console.error('Failed to fetch add-on products:', error);
    return [];
  }
}

export async function purchaseSubscription(
  sku: string,
  userId: string,
): Promise<void> {
  const connected = await initializeIAP();
  const iap = await loadIAPModule();

  if (!connected || !iap) {
    throw createIAPUnavailableError();
  }

  await iap.requestPurchase({
    request: {
      apple: {
        sku,
        appAccountToken: userId,
      },
      google: {
        skus: [sku],
      },
    },
    type: 'subs',
  });
}

export async function completeTransaction(
  purchase: Purchase,
  isConsumable = false,
): Promise<void> {
  const iap = await loadIAPModule();
  if (!iap) {
    throw createIAPUnavailableError();
  }

  await iap.finishTransaction({
    purchase,
    isConsumable,
  });
}

export async function validateAndActivateSubscription(
  purchase: Purchase,
  userId: string,
): Promise<{ success: boolean; tier: SubscriptionTierKey; message: string }> {
  const originalTransactionId =
    'originalTransactionIdentifierIOS' in purchase
      ? purchase.originalTransactionIdentifierIOS ?? null
      : null;

  const { data, error } = await supabase.functions.invoke(
    'validate-apple-receipt',
    {
      body: JSON.stringify({
        userId,
        productId: purchase.productId,
        transactionId: purchase.id,
        purchaseToken: purchase.purchaseToken ?? null,
        transactionDate: purchase.transactionDate,
        originalTransactionId,
        platform: 'ios',
      }),
      headers: { 'Content-Type': 'application/json' },
    },
  );

  if (error) {
    console.error('Receipt validation error:', error);
    throw new Error('Failed to validate purchase with server');
  }

  if (!data?.success) {
    throw new Error(data?.message ?? 'Receipt validation rejected by server');
  }

  return {
    success: true,
    tier: data.tier as SubscriptionTierKey,
    message: data.message ?? 'Subscription activated',
  };
}

export async function restorePurchases(): Promise<Purchase[]> {
  const connected = await initializeIAP();
  const iap = await loadIAPModule();

  if (!connected || !iap) {
    throw createIAPUnavailableError();
  }

  return iap.getAvailablePurchases();
}

export async function restoreAndValidatePurchases(
  userId: string,
): Promise<SubscriptionTierKey[]> {
  const purchases = await restorePurchases();
  const restoredTiers = new Set<SubscriptionTierKey>();

  for (const purchase of purchases) {
    const tier = getTierFromProductId(purchase.productId);
    if (!tier) {
      continue;
    }

    await validateAndActivateSubscription(purchase, userId);
    await completeTransaction(purchase, false);
    restoredTiers.add(tier);
  }

  return Array.from(restoredTiers);
}

export async function checkActiveSubscriptions(): Promise<
  Array<{ productId: string; isActive: boolean }>
> {
  const connected = await initializeIAP();
  const iap = await loadIAPModule();

  if (!connected || !iap) {
    return [];
  }

  const active = await iap.getActiveSubscriptions(SUBSCRIPTION_SKUS);
  return active.map((sub) => ({
    productId: sub.productId,
    isActive: sub.isActive,
  }));
}

export async function openSubscriptionManagement(): Promise<boolean> {
  const iap = await loadIAPModule();

  if (iap) {
    try {
      iap.deepLinkToSubscriptions({});
      return true;
    } catch (error) {
      console.error('Failed to deep-link to Apple subscription settings:', error);
    }
  }

  try {
    await Linking.openURL('https://apps.apple.com/account/subscriptions');
    return true;
  } catch (error) {
    console.error('Failed to open Apple subscription settings:', error);
    return false;
  }
}

export function getTierFromProductId(
  productId: string,
): SubscriptionTierKey | null {
  if (productId === IOS_PRODUCT_IDS.starter) return 'starter';
  if (productId === IOS_PRODUCT_IDS.creatorPro) return 'creator_pro';
  return null;
}

export function getProductIdForTier(
  tier: 'starter' | 'creator_pro',
): string {
  return tier === 'starter'
    ? IOS_PRODUCT_IDS.starter
    : IOS_PRODUCT_IDS.creatorPro;
}

export function isIOSPlatform(): boolean {
  return Platform.OS === 'ios';
}
