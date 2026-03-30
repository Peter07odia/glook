import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import type { ProductOrSubscription, Purchase } from 'react-native-iap';

import type { SubscriptionTierKey } from '@/constants/subscriptions';
import { useUserStore } from '@/lib/store/userStore';

import {
  addPurchaseListeners,
  IAP_UNAVAILABLE_MESSAGE,
  initializeIAP,
  cleanupIAP,
  fetchSubscriptionProducts,
  purchaseSubscription,
  completeTransaction,
  restoreAndValidatePurchases,
  validateAndActivateSubscription,
  getTierFromProductId,
  getProductIdForTier,
  isIAPAvailable,
} from '@/services/payments/appleIAPService';

interface UseAppleIAPReturn {
  products: ProductOrSubscription[];
  loading: boolean;
  purchasing: boolean;
  buy: (tier: 'starter' | 'creator_pro') => Promise<void>;
  restore: () => Promise<void>;
  available: boolean;
  error: string | null;
  refreshProducts: () => Promise<void>;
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

  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    if (Platform.OS !== 'ios') {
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

        setAvailable(supported);
        if (!supported) {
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

              await completeTransaction(purchase, false);

              await useUserStore.getState().refreshProfile();

              const tier = getTierFromProductId(purchase.productId);
              if (tier) {
                callbacksRef.current?.onSuccess?.(tier);
              }

              if (mounted) {
                Alert.alert(
                  'Subscription Active',
                  result.message ||
                    'Your subscription has been activated successfully.',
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

            console.error('IAP purchase error:', error);
            const err = new Error(error.message || 'Purchase failed');
            callbacksRef.current?.onError?.(err);

            Alert.alert(
              'Purchase Failed',
              error.message || 'There was a problem completing your purchase.',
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
              : 'App Store subscription products are not available right now. Please try again.',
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
              : 'Failed to load App Store subscription products.',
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
      void cleanupIAP();
    };
  }, []);

  const refreshProducts = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      setAvailable(false);
      setProducts([]);
      setError(null);
      return;
    }

    setLoading(true);
    try {
      const supported = await isIAPAvailable();
      setAvailable(supported);

      if (!supported) {
        setProducts([]);
        setError(IAP_UNAVAILABLE_MESSAGE);
        return;
      }

      const connected = await initializeIAP();
      if (!connected) {
        setProducts([]);
        setAvailable(false);
        setError(IAP_UNAVAILABLE_MESSAGE);
        return;
      }

      const subs = await fetchSubscriptionProducts();
      setProducts(subs);
      setError(
        subs.length > 0
          ? null
          : 'App Store subscription products are not available right now. Please try again.',
      );
    } catch (error) {
      console.error('Failed to refresh App Store products:', error);
      setProducts([]);
      setAvailable(false);
      setError(
        error instanceof Error
          ? error.message
          : 'Failed to refresh App Store subscription products.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const buy = useCallback(
    async (tier: 'starter' | 'creator_pro') => {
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

      try {
        setPurchasing(true);
        const sku = getProductIdForTier(tier);
        await purchaseSubscription(sku, userId);
      } catch (error) {
        setPurchasing(false);
        console.error('Purchase request error:', error);
        const err =
          error instanceof Error ? error : new Error('Failed to start purchase');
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
