import React, { useMemo, useState, useCallback } from 'react';
import { View, Text, Alert, StyleSheet } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { useStripePaymentSheet } from '@/hooks/useStripePaymentSheet';
import { SUBSCRIPTION_TIERS } from '@/constants/subscriptions';
import type { SubscriptionTierKey } from '@/constants/stripeProducts';
import { useUserStore } from '@/lib/store/userStore';
import { Button } from '../ui/Button';

interface PurchaseFlowProps {
  tier: 'starter' | 'creator_pro';
  onSuccess?: (tier: SubscriptionTierKey) => void;
  onError?: (error: Error) => void;
  onCancel?: () => void;
}

export default function PurchaseFlow({
  tier,
  onSuccess,
  onError,
  onCancel,
}: PurchaseFlowProps) {
  const { user: authUser } = useAuth();
  const tierConfig = useMemo(() => SUBSCRIPTION_TIERS[tier], [tier]);
  const [stripeProcessing, setStripeProcessing] = useState(false);

  const {
    initializePaymentSheet,
    presentPaymentSheet,
    loading: stripeLoading,
  } = useStripePaymentSheet();

  const handleStripeCheckout = useCallback(async () => {
    if (!authUser) {
      Alert.alert('Sign In Required', 'Please sign in to complete your purchase.');
      return;
    }

    try {
      setStripeProcessing(true);

      const initialised = await initializePaymentSheet({
        amount: tierConfig.priceMonthlyUsd,
        customerEmail: authUser.email ?? undefined,
        metadata: {
          tier,
          source: 'stripe_payment_sheet',
        },
      });

      if (!initialised) {
        return;
      }

      const completed = await presentPaymentSheet();

      if (completed) {
        await useUserStore.getState().refreshProfile();

        Alert.alert(
          'Success!',
          `Payment received for the ${tierConfig.name} plan. Your subscription will update shortly.`,
          [
            {
              text: 'OK',
              onPress: () => onSuccess?.(tier),
            },
          ],
        );
      } else {
        onCancel?.();
      }
    } catch (err) {
      console.error('❌ Stripe checkout error:', err);
      Alert.alert(
        'Payment Failed',
        err instanceof Error ? err.message : 'There was a problem completing your payment.',
      );
      onError?.(err instanceof Error ? err : new Error('Stripe checkout failed'));
    } finally {
      setStripeProcessing(false);
    }
  }, [authUser, initializePaymentSheet, onCancel, onError, onSuccess, presentPaymentSheet, tier, tierConfig.name, tierConfig.priceMonthlyUsd]);

  return (
    <View style={styles.container}>
      <View style={styles.productInfo}>
        <Text style={styles.productName}>{tierConfig.name}</Text>
        <Text style={styles.productPrice}>
          ${tierConfig.priceMonthlyUsd}/month
        </Text>
        <Text style={styles.productSubtitle}>Includes:</Text>
        {tierConfig.perks.map((perk) => (
          <Text key={perk} style={styles.productPerk}>
            • {perk}
          </Text>
        ))}
      </View>

      <Button
        title={
          stripeProcessing || stripeLoading
            ? 'Preparing payment…'
            : 'Pay with Apple Pay / Card'
        }
        onPress={handleStripeCheckout}
        disabled={stripeProcessing || stripeLoading}
        isLoading={stripeProcessing || stripeLoading}
      />

      <Text style={styles.disclaimerText}>
        Payments are processed securely by Stripe. Apple Pay is used when available on your
        device. Subscriptions renew monthly and can be cancelled anytime from your account
        settings.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
  },
  productInfo: {
    marginBottom: 24,
    padding: 16,
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
  },
  productName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 8,
  },
  productPrice: {
    fontSize: 24,
    fontWeight: '700',
    color: '#4F46E5',
    marginBottom: 12,
  },
  productSubtitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 4,
  },
  productPerk: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 18,
  },
  disclaimerText: {
    marginTop: 16,
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
    lineHeight: 16,
  },
});
