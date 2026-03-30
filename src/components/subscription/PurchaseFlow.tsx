import React, { useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  Alert,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Check } from 'lucide-react-native';

import { useAuth } from '@/contexts/AuthContext';
import { useEntryTheme } from '@/contexts/EntryThemeContext';
import { useStripePaymentSheet } from '@/hooks/useStripePaymentSheet';
import { useAppleIAP } from '@/hooks/useAppleIAP';
import { SUBSCRIPTION_TIERS } from '@/constants/subscriptions';
import type { SubscriptionTierKey } from '@/constants/subscriptions';
import { useUserStore } from '@/lib/store/userStore';
import { Button } from '../ui/Button';

const TERMS_URL = 'https://glook.store/terms.html';
const PRIVACY_URL = 'https://glook.store/privacy.html';

const isIOS = Platform.OS === 'ios';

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
  const { palette, fonts } = useEntryTheme();
  const tierConfig = useMemo(() => SUBSCRIPTION_TIERS[tier], [tier]);
  const sectionTitle = useMemo(
    () => (tier === 'starter' ? 'What you unlock:' : 'Everything in Starter, plus:'),
    [tier],
  );
  const [stripeProcessing, setStripeProcessing] = useState(false);

  const {
    initializePaymentSheet,
    presentPaymentSheet,
    loading: stripeLoading,
  } = useStripePaymentSheet();

  const {
    products: iapProducts,
    loading: iapLoading,
    purchasing: iapPurchasing,
    buy: iapBuy,
    restore: iapRestore,
    available: iapAvailable,
    error: iapError,
    refreshProducts: refreshIapProducts,
  } = useAppleIAP(authUser?.id, {
    onSuccess,
    onError,
    onCancel,
  });

  const useAppleIAPFlow = isIOS;

  const iapProduct = useMemo(() => {
    if (!useAppleIAPFlow || iapProducts.length === 0) return null;
    const sku =
      tier === 'starter'
        ? 'com.colorsoflife.starter.monthly'
        : 'com.colorsoflife.creatorpro.monthly';
    return iapProducts.find((p) => p.id === sku) ?? null;
  }, [useAppleIAPFlow, iapProducts, tier]);

  const displayPrice = useMemo(() => {
    if (iapProduct?.displayPrice) {
      return iapProduct.displayPrice;
    }
    return `$${tierConfig.priceMonthlyUsd}`;
  }, [iapProduct, tierConfig.priceMonthlyUsd]);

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
      console.error('Stripe checkout error:', err);
      Alert.alert(
        'Payment Failed',
        err instanceof Error ? err.message : 'There was a problem completing your payment.',
      );
      onError?.(err instanceof Error ? err : new Error('Stripe checkout failed'));
    } finally {
      setStripeProcessing(false);
    }
  }, [authUser, initializePaymentSheet, onCancel, onError, onSuccess, presentPaymentSheet, tier, tierConfig.name, tierConfig.priceMonthlyUsd]);

  const handleAppleIAPCheckout = useCallback(() => {
    iapBuy(tier);
  }, [iapBuy, tier]);

  const processing = useAppleIAPFlow
    ? iapPurchasing || iapLoading
    : stripeProcessing || stripeLoading;
  const applePurchaseReady = Boolean(iapAvailable && iapProduct);
  const applePrimaryButtonTitle = processing
    ? 'Loading App Store purchase…'
    : applePurchaseReady
      ? `Get ${tierConfig.name} plan`
      : 'App Store subscription unavailable';

  return (
    <View style={styles.container}>
      <Text
        style={[
          styles.sectionTitle,
          { color: palette.text, fontFamily: fonts.bodyStrong },
        ]}
      >
        {sectionTitle}
      </Text>
      <View style={styles.perksList}>
        {tierConfig.perks.map((perk) => (
          <View key={perk} style={styles.perkRow}>
            <Check size={18} color={palette.ink} strokeWidth={2.5} />
            <Text
              style={[
                styles.perkText,
                { color: palette.text, fontFamily: fonts.body },
              ]}
            >
              {perk}
            </Text>
          </View>
        ))}
      </View>

      <Text
        style={[
          styles.limitsLink,
          { color: palette.textSoft, fontFamily: fonts.bodyMedium },
        ]}
      >
        Limits apply
      </Text>

      {useAppleIAPFlow ? (
        <>
          <Button
            title={applePrimaryButtonTitle}
            onPress={handleAppleIAPCheckout}
            disabled={processing || !applePurchaseReady}
            isLoading={processing}
            style={[styles.ctaButton, { backgroundColor: palette.ink }]}
            textStyle={[styles.ctaButtonText, { fontFamily: fonts.bodyStrong }]}
          />

          {!applePurchaseReady && !iapLoading && (
            <Text
              style={[
                styles.iapUnavailableText,
                { color: palette.textMuted, fontFamily: fonts.body },
              ]}
            >
              {iapError ??
                'App Store subscription products could not be loaded in this build.'}
            </Text>
          )}

          {iapLoading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={palette.ink} />
              <Text
                style={[
                  styles.loadingText,
                  { color: palette.textMuted, fontFamily: fonts.bodyMedium },
                ]}
              >
                Loading App Store subscription options…
              </Text>
            </View>
          )}

          {!applePurchaseReady && !iapLoading && (
            <TouchableOpacity
              onPress={refreshIapProducts}
              style={styles.retryButton}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.retryText,
                  { color: palette.ink, fontFamily: fonts.bodyStrong },
                ]}
              >
                Retry App Store Products
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={iapRestore}
            style={styles.restoreButton}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.restoreText,
                { color: palette.ink, fontFamily: fonts.bodyStrong },
              ]}
            >
              Restore Purchases
            </Text>
          </TouchableOpacity>
        </>
      ) : (
        <Button
          title={
            processing
              ? 'Preparing payment…'
              : `Get ${tierConfig.name} plan`
          }
          onPress={handleStripeCheckout}
          disabled={processing}
          isLoading={processing}
          style={[styles.ctaButton, { backgroundColor: palette.ink }]}
          textStyle={[styles.ctaButtonText, { fontFamily: fonts.bodyStrong }]}
        />
      )}

      <View style={styles.legalRow}>
        <TouchableOpacity
          onPress={() => Linking.openURL(TERMS_URL)}
          style={[styles.legalPill, { backgroundColor: palette.warmStone }]}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.legalPillText,
              { color: palette.textMuted, fontFamily: fonts.bodyMedium },
            ]}
          >
            Terms
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => Linking.openURL(PRIVACY_URL)}
          style={[styles.legalPill, { backgroundColor: palette.warmStone }]}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.legalPillText,
              { color: palette.textMuted, fontFamily: fonts.bodyMedium },
            ]}
          >
            Privacy Policy
          </Text>
        </TouchableOpacity>
      </View>

      <Text
        style={[
          styles.disclaimerText,
          { color: palette.textSoft, fontFamily: fonts.body },
        ]}
      >
        {useAppleIAPFlow
          ? 'Cancel anytime in Settings > Apple Account at least a day before each renewal date. Plan automatically renews until cancelled.'
          : `Cancel anytime. Plan automatically renews at ${displayPrice}/month until cancelled.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
  },
  sectionTitle: {
    fontSize: 15,
    marginBottom: 12,
  },
  perksList: {
    marginBottom: 8,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  perkText: {
    flex: 1,
    fontSize: 14,
    marginLeft: 10,
  },
  limitsLink: {
    fontSize: 13,
    textDecorationLine: 'underline' as const,
    marginBottom: 24,
  },
  ctaButton: {
    minHeight: 64,
    borderRadius: 999,
  },
  ctaButtonText: {
    fontSize: 17,
  },
  disclaimerText: {
    marginTop: 16,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  legalPill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginHorizontal: 6,
  },
  legalPillText: {
    fontSize: 13,
  },
  retryButton: {
    alignSelf: 'center',
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  retryText: {
    fontSize: 14,
  },
  restoreButton: {
    alignSelf: 'center',
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  restoreText: {
    fontSize: 14,
  },
  iapUnavailableText: {
    marginTop: 8,
    fontSize: 12,
    textAlign: 'center',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  loadingText: {
    fontSize: 13,
    marginLeft: 8,
  },
});
