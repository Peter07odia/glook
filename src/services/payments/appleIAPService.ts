import { Linking, NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import type { ProductOrSubscription, Purchase } from 'react-native-iap';

import { IOS_PRODUCT_IDS } from '@/constants/storeProducts';
import type { BillingPeriod, SubscriptionTierKey } from '@/constants/subscriptions';
import { supabase } from '@/lib/supabase';
import {
  ANDROID_STORE_PRODUCT_IDS,
  buildStorePurchaseRequest,
  describeStoreProductForDiagnostics,
  getAddOnSkus,
  getBillingPeriodFromStoreProductId,
  getStoreProductIdForTier,
  getSubscriptionSkus,
  getTierFromStoreProductId,
  isConsumableStoreProductId,
  type StorePlatform,
} from './storePurchaseModel';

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

const GOOGLE_PLAY_PACKAGE_NAME = 'com.glook.mobile';
const shouldLogStoreDiagnostics =
  __DEV__ && process.env.NODE_ENV !== 'test';

let connectionInitialized = false;
let initConnectionPromise: Promise<boolean> | null = null;
let endConnectionPromise: Promise<void> | null = null;
let iapModulePromise: Promise<LoadedIAPModule | null> | null = null;
let didLogLoadFailure = false;

export const IAP_UNAVAILABLE_MESSAGE =
  'Store purchases are unavailable in this build. Rebuild the app to enable them.';

function createIAPUnavailableError(): Error {
  return new Error(IAP_UNAVAILABLE_MESSAGE);
}

function logIAPLoadFailure(error: unknown): void {
  if (didLogLoadFailure) return;
  didLogLoadFailure = true;

  console.warn(
    'Store purchase runtime is unavailable. Falling back until the native app is rebuilt.',
    error,
  );
}

function getStorePlatform(): StorePlatform | null {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return null;
}

function hasNitroModulesSupport(): boolean {
  if (!getStorePlatform()) {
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
  if (!getStorePlatform()) return null;

  if (!iapModulePromise) {
    iapModulePromise = Promise.resolve().then(() => {
      if (!hasNitroModulesSupport()) {
        logIAPLoadFailure(
          new Error(
            'NitroModules native bridge is unavailable in this native build.',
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
  if (!getStorePlatform()) return false;

  if (endConnectionPromise) {
    try {
      await endConnectionPromise;
    } catch {
      // cleanupIAP logs endConnection failures; initialization can retry after it settles.
    }
  }

  if (connectionInitialized) return true;
  if (initConnectionPromise) return initConnectionPromise;

  initConnectionPromise = (async () => {
    const iap = await loadIAPModule();
    if (!iap) return false;

    const connected = await iap.initConnection();
    connectionInitialized = Boolean(connected);
    return connectionInitialized;
  })();

  try {
    return await initConnectionPromise;
  } catch (error) {
    console.error('Failed to initialize IAP connection:', error);
    connectionInitialized = false;
    return false;
  } finally {
    initConnectionPromise = null;
  }
}

export async function cleanupIAP(): Promise<void> {
  if (initConnectionPromise) {
    try {
      await initConnectionPromise;
    } catch {
      connectionInitialized = false;
    }
  }

  if (!connectionInitialized) return;
  if (endConnectionPromise) return endConnectionPromise;

  try {
    const iap = await loadIAPModule();
    if (!iap) return;

    connectionInitialized = false;
    endConnectionPromise = iap.endConnection().then(() => undefined);
    await endConnectionPromise;
  } catch (error) {
    connectionInitialized = false;
    console.error('Failed to cleanup IAP connection:', error);
  } finally {
    endConnectionPromise = null;
  }
}

async function fetchProductsWithActiveConnection({
  skus,
  type,
}: {
  skus: string[];
  type: 'subs' | 'in-app';
}): Promise<ProductOrSubscription[]> {
  const connected = await initializeIAP();
  if (!connected) return [];

  const iap = await loadIAPModule();
  if (!iap) return [];

  const products = await iap.fetchProducts({ skus, type });
  return products as ProductOrSubscription[];
}

function markIAPConnectionStale(error: unknown): void {
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');

  if (/init-connection|Connection not initialized/i.test(message)) {
    connectionInitialized = false;
  }
}

export async function fetchSubscriptionProducts(): Promise<ProductOrSubscription[]> {
  try {
    const platform = getStorePlatform();
    if (!platform) return [];

    return await fetchProductsWithActiveConnection({
      skus: getSubscriptionSkus(platform),
      type: 'subs',
    });
  } catch (error) {
    markIAPConnectionStale(error);
    console.error('Failed to fetch subscription products:', error);
    return [];
  }
}

export async function fetchAddOnProducts(): Promise<ProductOrSubscription[]> {
  try {
    const platform = getStorePlatform();
    if (!platform) return [];

    return await fetchProductsWithActiveConnection({
      skus: getAddOnSkus(platform),
      type: 'in-app',
    });
  } catch (error) {
    markIAPConnectionStale(error);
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
  const platform = getStorePlatform();

  if (!connected || !iap || !platform) {
    throw createIAPUnavailableError();
  }

  const products = platform === 'android'
    ? await iap.fetchProducts({ skus: [sku], type: 'subs' })
    : [];
  const product = products.find((entry) => entry.id === sku);
  if (shouldLogStoreDiagnostics && platform === 'android') {
    console.log('Google Play subscription purchase diagnostics:', {
      requestedSku: sku,
      fetchedProducts: products.map(describeStoreProductForDiagnostics),
      selectedProduct: describeStoreProductForDiagnostics(product),
    });
  }

  await iap.requestPurchase(
    buildStorePurchaseRequest({
      platform,
      productId: sku,
      productType: 'subs',
      userId,
      product,
    }),
  );
}

export async function purchaseConsumable(
  sku: string,
  userId: string,
): Promise<void> {
  const connected = await initializeIAP();
  const iap = await loadIAPModule();
  const platform = getStorePlatform();

  if (!connected || !iap || !platform) {
    throw createIAPUnavailableError();
  }

  await iap.requestPurchase(
    buildStorePurchaseRequest({
      platform,
      productId: sku,
      productType: 'in-app',
      userId,
    }),
  );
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
): Promise<{ success: boolean; tier: SubscriptionTierKey | 'add_on'; message: string }> {
  const isAndroidPurchase =
    Platform.OS === 'android' ||
    String(purchase.store) === 'play-store' ||
    purchase.platform === 'android' ||
    (getTierFromStoreProductId(purchase.productId) !== null &&
      (purchase.productId === ANDROID_STORE_PRODUCT_IDS.proMonthly ||
        purchase.productId === ANDROID_STORE_PRODUCT_IDS.proYearly));

  if (isAndroidPurchase) {
    const transactionId = purchase.transactionId ?? purchase.id;
    const { data, error } = await supabase.functions.invoke(
      'validate-google-play-purchase',
      {
        body: JSON.stringify({
          productId: purchase.productId,
          transactionId,
          purchaseToken: purchase.purchaseToken ?? null,
          transactionDate: purchase.transactionDate,
          packageName: GOOGLE_PLAY_PACKAGE_NAME,
          platform: 'android',
        }),
        headers: { 'Content-Type': 'application/json' },
      },
    );

    if (error) {
      console.error('Google Play validation error:', error);
      throw new Error('Failed to validate purchase with server');
    }

    if (!data?.success) {
      throw new Error(data?.message ?? 'Google Play validation rejected by server');
    }

    return {
      success: true,
      tier: (data.tier ?? getTierFromStoreProductId(purchase.productId) ?? 'pro') as SubscriptionTierKey | 'add_on',
      message: data.message ?? 'Subscription activated',
    };
  }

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
    tier: data.tier as SubscriptionTierKey | 'add_on',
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
    await completeTransaction(purchase, isConsumableStoreProductId(purchase.productId));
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

  const platform = getStorePlatform();
  if (!platform) return [];

  const active = await iap.getActiveSubscriptions(getSubscriptionSkus(platform));
  return active.map((sub) => ({
    productId: sub.productId,
    isActive: sub.isActive,
  }));
}

export async function openSubscriptionManagement(): Promise<boolean> {
  // On Android, the native deep-link reliably opens the Play subscription
  // screen. On iOS the native deepLinkToSubscriptions can silently no-op
  // (sandbox / no App Store session), so open the App Store subscriptions
  // URL directly, which reliably launches the manager.
  if (Platform.OS === 'android') {
    const iap = await loadIAPModule();
    if (iap) {
      try {
        iap.deepLinkToSubscriptions({ packageNameAndroid: GOOGLE_PLAY_PACKAGE_NAME });
        return true;
      } catch (error) {
        console.error('Failed to deep-link to subscription settings:', error);
      }
    }
  }

  try {
    await Linking.openURL(
      Platform.OS === 'android'
        ? 'https://play.google.com/store/account/subscriptions'
        : 'https://apps.apple.com/account/subscriptions',
    );
    return true;
  } catch (error) {
    console.error('Failed to open subscription settings:', error);
    return false;
  }
}

export function getTierFromProductId(
  productId: string,
): SubscriptionTierKey | null {
  return getTierFromStoreProductId(productId);
}

export function getBillingPeriodFromProductId(
  productId: string,
): BillingPeriod | null {
  return getBillingPeriodFromStoreProductId(productId);
}

export function getProductIdForTier(
  tier: SubscriptionTierKey,
  period: BillingPeriod = 'monthly',
): string | null {
  return getStoreProductIdForTier(getStorePlatform() ?? 'ios', tier, period);
}

export function isIOSPlatform(): boolean {
  return Platform.OS === 'ios';
}
