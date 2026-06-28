import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import type { ProductOrSubscription, Purchase } from 'react-native-iap';

import type { BillingPeriod, SubscriptionTierKey } from '@/constants/subscriptions';
import { useUserStore } from '@/lib/store/userStore';

import {
  addPurchaseListeners,
  IAP_UNAVAILABLE_MESSAGE,
  initializeIAP,
  fetchSubscriptionProducts,
  purchaseSubscription,
  completeTransaction,
  restoreAndValidatePurchases,
  validateAndActivateSubscription,
  getProductIdForTier,
  isIAPAvailable,
} from '@/services/payments/appleIAPService';
import {
  getStoreCatalogUnavailableMessage,
  isConsumableStoreProductId,
  isStoreCatalogUnavailableError,
} from '@/services/payments/storePurchaseModel';
import { resolveSuccessAlert } from '@/services/payments/purchaseSuccessUi';

interface UseAppleIAPReturn {
  products: ProductOrSubscription[];
  loading: boolean;
  purchasing: boolean;
  buy: (period: BillingPeriod) => Promise<void>;
  restore: () => Promise<void>;
  available: boolean;
  error: string | null;
  refreshProducts: () => Promise<ProductOrSubscription[]>;
}

export function useAppleIAP(
  userId: string | undefined,
  callbacks?: {
    onSuccess?: (tier: SubscriptionTierKey) => void;
    onError?: (error: Error) => void;
    onCancel?: () => void;
  },
): UseAppleIAPReturn {
  const [products, setProducts] = useState<ProductOrSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storePurchasesSupported = Platform.OS === 'ios' || Platform.OS === 'android';

  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    if (!storePurchasesSupported) {
      setAvailable(false);
      setError(null);
      return;
    }

    let listeners: { remove: () => void } | null = null;
    let mounted = true;

    const setup = async () => {
      setLoading(true);
      try {
        const supported = await isIAPAvailable();
        if (!mounted) return;

        if (!supported) {
          setAvailable(false);
          setProducts([]);
          setError(IAP_UNAVAILABLE_MESSAGE);
          return;
        }

        setError(null);

        const connected = await initializeIAP();
        if (!connected || !mounted) {
          setProducts([]);
          setAvailable(false);
          setError(IAP_UNAVAILABLE_MESSAGE);
          return;
        }

        setAvailable(true);

        listeners = await addPurchaseListeners({
          onPurchaseUpdated: async (purchase: Purchase) => {
            if (!mounted) return;

            try {
              setPurchasing(true);
              const currentUserId = userIdRef.current;
              if (!currentUserId) {
                throw new Error('User not authenticated');
              }

              const result = await validateAndActivateSubscription(
                purchase,
                currentUserId,
              );

              await completeTransaction(
                purchase,
                isConsumableStoreProductId(purchase.productId),
              );

              await useUserStore.getState().refreshProfile();

              const decision = resolveSuccessAlert(result);
              if (decision.activated && result.tier === 'pro') {
                callbacksRef.current?.onSuccess?.('pro');
              }

              if (mounted) {
                Alert.alert(
                  decision.title,
                  result.message ||
                    'Your purchase has been processed successfully.',
                );
              }
            } catch (error) {
              console.error('Purchase processing error:', error);
              const err =
                error instanceof Error
                  ? error
                  : new Error('Purchase processing failed');
              callbacksRef.current?.onError?.(err);

              if (mounted) {
                Alert.alert(
                  'Purchase Error',
                  err.message ||
                    'There was a problem processing your purchase.',
                );
              }
            } finally {
              if (mounted) setPurchasing(false);
            }
          },
          onPurchaseError: (error) => {
            if (!mounted) return;

            setPurchasing(false);

            if (error.code === 'E_USER_CANCELLED') {
              callbacksRef.current?.onCancel?.();
              return;
            }

            const isCatalogUnavailable = isStoreCatalogUnavailableError(error);
            const err = new Error(
              isCatalogUnavailable
                ? getStoreCatalogUnavailableMessage()
                : error.message || 'Purchase failed',
            );
            if (isCatalogUnavailable) {
              console.warn('IAP product unavailable in store catalog:', error);
            } else {
              console.error('IAP purchase error:', error);
            }
            callbacksRef.current?.onError?.(err);

            Alert.alert(
              'Purchase Failed',
              err.message || 'There was a problem completing your purchase.',
            );
          },
        });

        if (!mounted) {
          listeners?.remove();
          return;
        }

        const subs = await fetchSubscriptionProducts();
        if (mounted) {
          setProducts(subs);
          setError(
            subs.length > 0
              ? null
              : 'Store subscription products are not available right now. Please try again.',
          );
        }
      } catch (error) {
        console.error('IAP setup error:', error);
        if (mounted) {
          setProducts([]);
          setAvailable(false);
          setError(
            error instanceof Error
              ? error.message
              : 'Failed to load store subscription products.',
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    setup();

    return () => {
      mounted = false;
      listeners?.remove();
    };
  }, [storePurchasesSupported]);

  const refreshProducts = useCallback(async () => {
    if (!storePurchasesSupported) {
      setAvailable(false);
      setProducts([]);
      setError(null);
      return [];
    }

    setLoading(true);
    try {
      const supported = await isIAPAvailable();
      setAvailable(supported);

      if (!supported) {
        setProducts([]);
        setError(IAP_UNAVAILABLE_MESSAGE);
        return [];
      }

      const connected = await initializeIAP();
      if (!connected) {
        setProducts([]);
        setAvailable(false);
        setError(IAP_UNAVAILABLE_MESSAGE);
        return [];
      }

      const subs = await fetchSubscriptionProducts();
      setProducts(subs);
      setError(
        subs.length > 0
          ? null
          : 'Store subscription products are not available right now. Please try again.',
      );
      return subs;
    } catch (error) {
      console.error('Failed to refresh store products:', error);
      setProducts([]);
      setAvailable(false);
      setError(
        error instanceof Error
          ? error.message
          : 'Failed to refresh store subscription products.',
      );
      return [];
    } finally {
      setLoading(false);
    }
  }, [storePurchasesSupported]);

  const buy = useCallback(
    async (period: BillingPeriod) => {
      if (!available) {
        const error = new Error(IAP_UNAVAILABLE_MESSAGE);
        callbacksRef.current?.onError?.(error);
        Alert.alert('Purchases Unavailable', error.message);
        return;
      }

      if (!userId) {
        Alert.alert(
          'Sign In Required',
          'Please sign in to complete your purchase.',
        );
        return;
      }

      const sku = getProductIdForTier('pro', period);
      if (!sku) {
        const err = new Error('Unable to find a matching store product.');
        callbacksRef.current?.onError?.(err);
        Alert.alert('Purchase Unavailable', err.message);
        return;
      }

      try {
        setPurchasing(true);
        await purchaseSubscription(sku, userId);
      } catch (error) {
        setPurchasing(false);
        const isCatalogUnavailable = isStoreCatalogUnavailableError(error);
        if (isCatalogUnavailable) {
          console.warn('Purchase request product unavailable:', error);
        } else {
          console.error('Purchase request error:', error);
        }
        const err =
          isCatalogUnavailable
            ? new Error(getStoreCatalogUnavailableMessage())
            : error instanceof Error
              ? error
              : new Error('Failed to start purchase');
        callbacksRef.current?.onError?.(err);
      }
    },
    [available, userId],
  );

  const restore = useCallback(async () => {
    if (!available) {
      Alert.alert('Purchases Unavailable', IAP_UNAVAILABLE_MESSAGE);
      return;
    }

    if (!userId) {
      Alert.alert(
        'Sign In Required',
        'Please sign in to restore your purchases.',
      );
      return;
    }

    setLoading(true);
    try {
      const restoredTiers = await restoreAndValidatePurchases(userId);

      if (restoredTiers.length === 0) {
        Alert.alert(
          'No Purchases Found',
          'We could not find any previous purchases to restore.',
        );
        return;
      }

      await useUserStore.getState().refreshProfile();
      Alert.alert('Restored', 'Your purchases have been restored successfully.');
    } catch (error) {
      console.error('Restore error:', error);
      Alert.alert(
        'Restore Failed',
        error instanceof Error
          ? error.message
          : 'We could not restore your purchases. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, [available, userId]);

  return {
    products,
    loading,
    purchasing,
    buy,
    restore,
    available,
    error,
    refreshProducts,
  };
}
