import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { ProductOrSubscription } from 'react-native-iap';
import { Check, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../contexts/AuthContext';
import { useEntryTheme } from '../../contexts/EntryThemeContext';
import {
  BillingPeriod,
  SUBSCRIPTION_TIERS,
  SubscriptionTierKey,
} from '../../constants/subscriptions';
import { useAppleIAP } from '../../hooks/useAppleIAP';
import PurchaseFlow from '../subscription/PurchaseFlow';
import {
  fetchAddOnProducts,
  getProductIdForTier,
  IAP_UNAVAILABLE_MESSAGE,
  openSubscriptionManagement,
  purchaseConsumable,
} from '../../services/payments/appleIAPService';
import { ADD_ON_PRODUCTS } from '../../constants/subscriptions';
import {
  getStoreCatalogUnavailableMessageForPlatform,
  getStoreAddOnProductId,
  isStoreCatalogUnavailableError,
  type StoreAddOnProductKey,
  type StorePlatform,
} from '../../services/payments/storePurchaseModel';
import { buildSubscriptionAddOnLinks } from './subscriptionAddOnLinks';

const TERMS_URL = 'https://glook.store/terms.html';
const PRIVACY_URL = 'https://glook.store/privacy.html';

type EntryPalette = ReturnType<typeof useEntryTheme>['palette'];

function getPaywallTheme(palette: EntryPalette) {
  return {
    overlay: palette.overlay,
    paper: palette.ivory,
    paperShadow: palette.panel,
    paperShadowDeep: palette.warmStone,
    card: palette.paper,
    cardBorder: palette.border,
    divider: palette.border,
    text: palette.text,
    body: palette.textMuted,
    muted: palette.textSoft,
    accentBg: palette.panel,
    accentBorder: palette.ink,
    accentText: palette.ink,
    accentContrast: palette.white,
    accentPill: palette.panel,
    button: palette.ink,
    buttonDisabled: palette.warmStoneDeep,
    legalPill: palette.warmStone,
    success: palette.ink,
    glow: 'rgba(17, 24, 39, 0.06)',
  } as const;
}

type PaywallTheme = ReturnType<typeof getPaywallTheme>;

export interface UsageSnapshot {
  tryOnCreditsTotal: number;
  tryOnCreditsUsed: number;
  tryOnCreditsRemaining: number;
  videoCreditsTotal: number;
  videoCreditsUsed: number;
  videoCreditsRemaining: number;
  usageResetLabel: string | null;
}

interface SubscriptionModalProps {
  visible: boolean;
  onClose: () => void;
  currentTier: SubscriptionTierKey;
  introPeriodActive: boolean;
  usage: UsageSnapshot;
  onSelectPlan: (tier: SubscriptionTierKey) => void;
  onSubscriptionUpdated?: () => void | Promise<void>;
}

interface SubscriptionContentProps {
  currentTier: SubscriptionTierKey;
  introPeriodActive: boolean;
  usage: UsageSnapshot;
  onSelectPlan: (tier: SubscriptionTierKey) => void;
  onSubscriptionUpdated?: () => void | Promise<void>;
  onDismiss?: () => void;
  variant?: 'modal' | 'embedded';
}

function formatUsdPrice(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function getPriceLabel(
  period: BillingPeriod,
  products: ProductOrSubscription[],
): string {
  const productId = getProductIdForTier('pro', period);
  const product = products.find((entry) => entry.id === productId);
  if (product?.displayPrice) {
    return product.displayPrice;
  }
  const config = SUBSCRIPTION_TIERS.pro;
  return formatUsdPrice(period === 'yearly' ? config.priceYearlyUsd : config.priceMonthlyUsd);
}

const SubscriptionPlansContent: React.FC<SubscriptionContentProps> = ({
  currentTier,
  introPeriodActive,
  usage,
  onSelectPlan,
  onSubscriptionUpdated,
  onDismiss,
  variant = 'modal',
}) => {
  const { brand, palette, fonts } = useEntryTheme();
  const { user: authUser } = useAuth();
  const insets = useSafeAreaInsets();
  const isEmbedded = variant === 'embedded';
  const theme = useMemo(() => getPaywallTheme(palette), [palette]);
  const proConfig = SUBSCRIPTION_TIERS.pro;
  const isCurrent = currentTier === 'pro';
  const storePurchasesSupported = Platform.OS === 'ios' || Platform.OS === 'android';
  const storePlatform: StorePlatform | null = Platform.OS === 'android'
    ? 'android'
    : Platform.OS === 'ios'
      ? 'ios'
      : null;
  const [selectedPeriod, setSelectedPeriod] = useState<BillingPeriod>('yearly');
  const [showPurchaseFlow, setShowPurchaseFlow] = useState(false);

  const handlePurchaseSuccess = useCallback(
    async (_tier: SubscriptionTierKey) => {
      setShowPurchaseFlow(false);
      await onSubscriptionUpdated?.();
      onDismiss?.();
    },
    [onDismiss, onSubscriptionUpdated],
  );

  const handlePurchaseError = useCallback((error: Error) => {
    if (isStoreCatalogUnavailableError(error)) {
      console.warn('Purchase unavailable in store catalog:', error.message);
      return;
    }
    console.error('Purchase failed:', error);
  }, []);

  const handlePurchaseCancel = useCallback(() => {
    setShowPurchaseFlow(false);
  }, []);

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
    onSuccess: handlePurchaseSuccess,
    onError: handlePurchaseError,
    onCancel: handlePurchaseCancel,
  });

  const [powerPackPriceLabel, setPowerPackPriceLabel] = useState<string>(
    `$${ADD_ON_PRODUCTS.tryOnPowerPack.priceUsd.toFixed(2)}`,
  );
  const [videoPackPriceLabel, setVideoPackPriceLabel] = useState<string>(
    `$${ADD_ON_PRODUCTS.videoPack.priceUsd.toFixed(2)}`,
  );

  useEffect(() => {
    if (!storePurchasesSupported || !iapAvailable || !storePlatform) return;
    let cancelled = false;
    (async () => {
      try {
        const addOns = await fetchAddOnProducts();
        if (cancelled) return;
        const powerPackProductId = getStoreAddOnProductId(storePlatform, 'tryOnPowerPack');
        const videoPackProductId = getStoreAddOnProductId(storePlatform, 'videoPack');
        const powerPack = addOns.find((p) => p.id === powerPackProductId);
        const videoPack = addOns.find((p) => p.id === videoPackProductId);
        if (powerPack?.displayPrice) {
          setPowerPackPriceLabel(powerPack.displayPrice);
        }
        if (videoPack?.displayPrice) {
          setVideoPackPriceLabel(videoPack.displayPrice);
        }
      } catch (err) {
        console.warn('Could not load add-on product prices:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [iapAvailable, storePlatform, storePurchasesSupported]);

  const addOnLinks = useMemo(
    () => buildSubscriptionAddOnLinks({ powerPackPriceLabel, videoPackPriceLabel }),
    [powerPackPriceLabel, videoPackPriceLabel],
  );

  const handleBuyAddOn = useCallback(async (addOn: StoreAddOnProductKey) => {
    if (!storePurchasesSupported || !storePlatform) return;
    if (!authUser?.id) {
      Alert.alert('Sign In Required', 'Please sign in to complete your purchase.');
      return;
    }
    if (!iapAvailable) {
      Alert.alert('Purchases Unavailable', IAP_UNAVAILABLE_MESSAGE);
      return;
    }
    try {
      await purchaseConsumable(getStoreAddOnProductId(storePlatform, addOn), authUser.id);
    } catch (err) {
      console.error(`${addOn} purchase failed:`, err);
      Alert.alert(
        'Purchase Failed',
        err instanceof Error ? err.message : 'There was a problem starting the purchase.',
      );
    }
  }, [authUser?.id, iapAvailable, storePlatform, storePurchasesSupported]);

  const priceLabels = useMemo(
    () => ({
      monthly: getPriceLabel('monthly', iapProducts),
      yearly: getPriceLabel('yearly', iapProducts),
    }),
    [iapProducts],
  );

  const yearlyHeadlineLabel = `${formatUsdPrice(proConfig.yearlyEffectiveMonthlyUsd)}/mo`;
  const yearlyCaptionLabel = `${priceLabels.yearly} billed annually`;
  const monthlyCaptionLabel = 'Billed monthly · cancel anytime';

  const handleOpenLimits = useCallback(() => {
    Alert.alert('Limits apply', proConfig.fairUseCopy);
  }, [proConfig.fairUseCopy]);

  const isPurchaseReady = useMemo(() => {
    if (!storePurchasesSupported) return true;
    if (isCurrent) return true;
    const productId = getProductIdForTier('pro', selectedPeriod);
    return Boolean(iapAvailable && iapProducts.find((entry) => entry.id === productId));
  }, [iapAvailable, iapProducts, isCurrent, selectedPeriod, storePurchasesSupported]);

  const handlePrimaryAction = useCallback(async () => {
    if (isCurrent) {
      if (storePurchasesSupported) {
        await openSubscriptionManagement();
        return;
      }
      onSelectPlan('pro');
      return;
    }

    if (storePurchasesSupported) {
      if (!isPurchaseReady) {
        const refreshedProducts = await refreshIapProducts();
        const productId = getProductIdForTier('pro', selectedPeriod);
        const loadedProduct = productId
          ? refreshedProducts.find((entry) => entry.id === productId)
          : null;

        if (!loadedProduct) {
          const platform = storePlatform ?? (Platform.OS === 'android' ? 'android' : 'ios');
          Alert.alert(
            'Subscription Unavailable',
            getStoreCatalogUnavailableMessageForPlatform(platform),
          );
          return;
        }
      }
      await iapBuy(selectedPeriod);
      return;
    }

    setShowPurchaseFlow(true);
  }, [iapBuy, isCurrent, isPurchaseReady, onSelectPlan, refreshIapProducts, selectedPeriod, storePlatform, storePurchasesSupported]);

  const handleRestorePurchases = useCallback(async () => {
    await iapRestore();
    await onSubscriptionUpdated?.();
  }, [iapRestore, onSubscriptionUpdated]);

  const buttonLabel = isCurrent
    ? 'Manage current plan'
    : storePurchasesSupported
      ? isPurchaseReady
        ? `Get ${proConfig.name}`
        : `Retry ${Platform.OS === 'android' ? 'Google Play' : 'App Store'} products`
      : 'Continue to purchase';

  const [showDetails, setShowDetails] = useState(false);

  const allFeatures = useMemo(
    () => [
      `${proConfig.monthlyTryOnCredits} try-ons every month`,
      `${proConfig.monthlyVariationCredits} pose, scene & color variations`,
      `${proConfig.monthlyVideoCredits} AI videos every month`,
      ...proConfig.perks,
    ],
    [proConfig],
  );

  if (showPurchaseFlow && !storePurchasesSupported) {
    return (
      <View style={[styles.embeddedContainer, { backgroundColor: theme.paper }]}>
        <View
          style={[
            styles.purchaseHeader,
            {
              paddingTop: isEmbedded ? 28 : Math.max(insets.top + 18, 28),
            },
          ]}
        >
          <TouchableOpacity
            onPress={handlePurchaseCancel}
            style={styles.closeButton}
            activeOpacity={0.72}
          >
            <X size={30} color={theme.text} strokeWidth={1.8} />
          </TouchableOpacity>

          <Text
            style={[
              styles.heroTitle,
              { fontFamily: fonts.displayStrong, color: theme.text },
            ]}
          >
            Complete purchase
          </Text>
          <Text
            style={[
              styles.heroSubtitle,
              { fontFamily: fonts.bodyMedium, color: theme.body },
            ]}
          >
            Finish checkout for {brand.name} {proConfig.name}
          </Text>
        </View>

        <ScrollView
          style={styles.purchaseScroll}
          contentContainerStyle={styles.purchaseScrollContent}
          showsVerticalScrollIndicator={false}
        >
          <PurchaseFlow
            tier="pro"
            billingPeriod={selectedPeriod}
            onSuccess={handlePurchaseSuccess}
            onError={handlePurchaseError}
            onCancel={handlePurchaseCancel}
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.embeddedContainer, { backgroundColor: theme.paper }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: isEmbedded ? 28 : Math.max(insets.top + 24, 34),
            paddingBottom: isEmbedded ? 40 : Math.max(insets.bottom + 24, 34),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {!isEmbedded ? (
          <TouchableOpacity
            onPress={onDismiss}
            style={styles.closeButton}
            activeOpacity={0.72}
          >
            <X size={32} color={theme.text} strokeWidth={1.8} />
          </TouchableOpacity>
        ) : null}

        <View
          style={[
            styles.planSection,
            {
              backgroundColor: theme.accentBg,
              borderColor: theme.accentBorder,
              shadowColor: theme.text,
            },
          ]}
        >
          <View style={styles.planHeaderRow}>
            <Image
              source={require('../../../assets/glook-lettering.png')}
              style={styles.planLogo}
              resizeMode="contain"
              accessibilityLabel="Glook"
            />
          </View>

          {isCurrent ? (
            <View style={styles.currentPillRow}>
              <View style={[styles.currentPill, { backgroundColor: theme.accentPill }]}>
                <Text
                  style={[
                    styles.currentPillText,
                    { fontFamily: fonts.bodyStrong, color: theme.accentText },
                  ]}
                >
                  Current
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.periodToggleWrapper}>
            <View
              style={[
                styles.recommendedBadge,
                { backgroundColor: theme.accentText },
              ]}
              pointerEvents="none"
            >
              <Text
                style={[
                  styles.recommendedBadgeText,
                  { fontFamily: fonts.bodyStrong, color: theme.accentContrast },
                ]}
              >
                Recommended
              </Text>
            </View>

          <View
            style={[
              styles.periodToggleRow,
              {
                backgroundColor: theme.card,
                borderColor: theme.cardBorder,
              },
            ]}
            accessibilityRole="radiogroup"
          >
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setSelectedPeriod('monthly')}
              accessibilityRole="radio"
              accessibilityState={{ selected: selectedPeriod === 'monthly' }}
              style={[
                styles.periodToggleButton,
                selectedPeriod === 'monthly' && {
                  backgroundColor: theme.accentText,
                },
              ]}
            >
              <Text
                style={[
                  styles.periodToggleText,
                  {
                    fontFamily: fonts.bodyStrong,
                    color:
                      selectedPeriod === 'monthly'
                        ? theme.accentContrast
                        : theme.text,
                  },
                ]}
              >
                Monthly
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setSelectedPeriod('yearly')}
              accessibilityRole="radio"
              accessibilityState={{ selected: selectedPeriod === 'yearly' }}
              style={[
                styles.periodToggleButton,
                selectedPeriod === 'yearly' && {
                  backgroundColor: theme.accentText,
                },
              ]}
            >
              <Text
                style={[
                  styles.periodToggleText,
                  {
                    fontFamily: fonts.bodyStrong,
                    color:
                      selectedPeriod === 'yearly'
                        ? theme.accentContrast
                        : theme.text,
                  },
                ]}
              >
                Yearly
              </Text>
              <View
                style={[
                  styles.savingsBadge,
                  {
                    backgroundColor:
                      selectedPeriod === 'yearly'
                        ? theme.accentContrast
                        : theme.accentBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.savingsBadgeText,
                    {
                      fontFamily: fonts.bodyStrong,
                      color:
                        selectedPeriod === 'yearly'
                          ? theme.accentText
                          : theme.text,
                    },
                  ]}
                >
                  Save {proConfig.yearlyDiscountPercent}%
                </Text>
              </View>
            </TouchableOpacity>
          </View>
          </View>

          <View
            style={[
              styles.priceCard,
              {
                backgroundColor: theme.card,
                borderColor: theme.cardBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.priceValue,
                { fontFamily: fonts.bodyStrong, color: theme.text },
              ]}
            >
              {selectedPeriod === 'yearly' ? yearlyHeadlineLabel : priceLabels.monthly}
            </Text>
            <Text
              style={[
                styles.priceCaption,
                { fontFamily: fonts.bodyMedium, color: theme.body },
              ]}
            >
              {selectedPeriod === 'yearly' ? yearlyCaptionLabel : monthlyCaptionLabel}
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.86}
            onPress={() => {
              void handlePrimaryAction();
            }}
            disabled={iapPurchasing || iapLoading}
            style={[
              styles.primaryButton,
              {
                backgroundColor:
                  iapPurchasing || iapLoading
                    ? theme.buttonDisabled
                    : theme.button,
              },
            ]}
          >
            <Text
              style={[
                styles.primaryButtonText,
                { fontFamily: fonts.bodyStrong, color: theme.accentContrast },
              ]}
            >
              {iapPurchasing ? 'Processing…' : buttonLabel}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setShowDetails(true)}
            style={styles.detailsLink}
          >
            <Text
              style={[
                styles.detailsLinkText,
                { fontFamily: fonts.bodyStrong, color: theme.text },
              ]}
            >
              See everything you get →
            </Text>
          </TouchableOpacity>
        </View>

        {storePurchasesSupported ? (
          <View style={styles.bouncerSection}>
            <Text
              style={[
                styles.bouncerEyebrow,
                { fontFamily: fonts.bodyMedium, color: theme.muted },
              ]}
            >
              Not ready to subscribe?
            </Text>
            <View style={styles.bouncerLinkList}>
              {addOnLinks.map((link) => (
                <TouchableOpacity
                  key={link.key}
                  activeOpacity={0.75}
                  onPress={() => {
                    void handleBuyAddOn(link.key);
                  }}
                  disabled={iapPurchasing}
                  style={styles.bouncerLink}
                >
                  <Text
                    style={[
                      styles.bouncerLinkText,
                      { fontFamily: fonts.bodyStrong, color: theme.text },
                    ]}
                  >
                    {link.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.footer}>
          {storePurchasesSupported ? (
            <>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => {
                  void handleRestorePurchases();
                }}
                disabled={iapLoading || iapPurchasing}
                style={styles.utilityLink}
              >
                <Text
                  style={[
                    styles.utilityLinkText,
                    { fontFamily: fonts.bodyStrong, color: theme.text },
                  ]}
                >
                  {iapLoading ? 'Loading store products…' : 'Restore Purchases'}
                </Text>
              </TouchableOpacity>

              {iapError && !iapLoading ? (
                <>
                  <Text
                    style={[
                      styles.errorText,
                      { fontFamily: fonts.body, color: theme.body },
                    ]}
                  >
                    {iapError}
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => {
                      void refreshIapProducts();
                    }}
                    style={styles.utilityLink}
                  >
                    <Text
                      style={[
                        styles.utilityLinkText,
                        { fontFamily: fonts.bodyStrong, color: theme.text },
                      ]}
                    >
                      Retry store products
                    </Text>
                  </TouchableOpacity>
                </>
              ) : null}
            </>
          ) : null}

          <View style={styles.legalRow}>
            <TouchableOpacity
              onPress={() => Linking.openURL(TERMS_URL)}
              style={[styles.legalPill, { backgroundColor: theme.legalPill }]}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.legalPillText,
                  { fontFamily: fonts.bodyMedium, color: theme.body },
                ]}
              >
                Terms
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => Linking.openURL(PRIVACY_URL)}
              style={[styles.legalPill, { backgroundColor: theme.legalPill }]}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.legalPillText,
                  { fontFamily: fonts.bodyMedium, color: theme.body },
                ]}
              >
                Privacy Policy
              </Text>
            </TouchableOpacity>
          </View>

          {storePurchasesSupported ? (
            <Text
              style={[
                styles.disclaimer,
                { fontFamily: fonts.body, color: theme.muted },
              ]}
            >
              {Platform.OS === 'android'
                ? 'Cancel anytime in Google Play Subscriptions before each renewal date. Plans renew automatically until cancelled.'
                : 'Cancel anytime in Settings > Apple Account at least a day before each renewal date. Plans renew automatically until cancelled.'}
            </Text>
          ) : null}

        </View>
      </ScrollView>

      <Modal
        visible={showDetails}
        animationType="slide"
        transparent
        onRequestClose={() => setShowDetails(false)}
      >
        <View style={[styles.detailsOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.detailsSheet, { backgroundColor: theme.paper }]}>
            <View style={styles.detailsHeader}>
              <Image
                source={require('../../../assets/glook-lettering.png')}
                style={styles.detailsLogo}
                resizeMode="contain"
                accessibilityLabel="Glook"
              />
              <TouchableOpacity
                onPress={() => setShowDetails(false)}
                style={styles.detailsCloseButton}
                activeOpacity={0.72}
              >
                <X size={28} color={theme.text} strokeWidth={1.8} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.detailsScroll}
              contentContainerStyle={styles.detailsScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Text
                style={[
                  styles.featureHeading,
                  { fontFamily: fonts.bodyStrong, color: theme.text },
                ]}
              >
                Every month you get:
              </Text>

              {allFeatures.map((item) => (
                <View key={item} style={styles.featureRow}>
                  <Check size={18} color={theme.success} strokeWidth={2.6} />
                  <Text
                    style={[
                      styles.featureText,
                      { fontFamily: fonts.body, color: theme.body },
                    ]}
                  >
                    {item}
                  </Text>
                </View>
              ))}

              <Text
                style={[
                  styles.featureHeading,
                  { fontFamily: fonts.bodyStrong, color: theme.text, marginTop: 18 },
                ]}
              >
                Fair use:
              </Text>
              <Text
                style={[
                  styles.featureText,
                  { fontFamily: fonts.body, color: theme.body, marginLeft: 0 },
                ]}
              >
                {proConfig.fairUseCopy}
              </Text>

              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => setShowDetails(false)}
                style={[styles.primaryButton, { backgroundColor: theme.button, marginTop: 24 }]}
              >
                <Text
                  style={[
                    styles.primaryButtonText,
                    { fontFamily: fonts.bodyStrong, color: theme.accentContrast },
                  ]}
                >
                  Got it
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  visible,
  onClose,
  currentTier,
  introPeriodActive,
  usage,
  onSelectPlan,
  onSubscriptionUpdated,
}) => {
  const { palette } = useEntryTheme();
  const theme = useMemo(() => getPaywallTheme(palette), [palette]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { backgroundColor: theme.overlay }]}>
        <View style={styles.sheetStack}>
          <View
            style={[
              styles.sheetShadowDeep,
              { backgroundColor: theme.paperShadowDeep },
            ]}
          />
          <View
            style={[
              styles.sheetShadowSoft,
              { backgroundColor: theme.paperShadow },
            ]}
          />
          <View style={[styles.sheet, { backgroundColor: theme.paper }]}>
            <SubscriptionPlansContent
              currentTier={currentTier}
              introPeriodActive={introPeriodActive}
              usage={usage}
              onSelectPlan={onSelectPlan}
              onSubscriptionUpdated={onSubscriptionUpdated}
              onDismiss={onClose}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default SubscriptionModal;
export { SubscriptionPlansContent };

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetStack: {
    position: 'relative',
    minHeight: '92%',
  },
  sheetShadowDeep: {
    position: 'absolute',
    top: 24,
    left: 38,
    right: 38,
    bottom: 0,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
  },
  sheetShadowSoft: {
    position: 'absolute',
    top: 12,
    left: 18,
    right: 18,
    bottom: 0,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
  },
  sheet: {
    flex: 1,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    overflow: 'hidden',
  },
  embeddedContainer: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
  },
  closeButton: {
    alignSelf: 'flex-start',
    marginBottom: 12,
    padding: 8,
    marginLeft: 2,
  },
  heroTitle: {
    fontSize: 34,
    lineHeight: 40,
    textAlign: 'center',
    marginBottom: 12,
  },
  heroSubtitle: {
    fontSize: 17,
    lineHeight: 24,
    textAlign: 'center',
  },
  planSection: {
    borderRadius: 26,
    borderWidth: 2,
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 18,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.14,
    shadowRadius: 28,
    elevation: 10,
  },
  planHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    marginTop: 4,
  },
  planLogo: {
    width: 280,
    height: 90,
  },
  currentPillRow: {
    alignItems: 'center',
    marginBottom: 10,
  },
  currentPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  currentPillText: {
    fontSize: 12,
    lineHeight: 14,
  },
  periodToggleWrapper: {
    position: 'relative',
    marginBottom: 18,
    marginTop: 10,
  },
  recommendedBadge: {
    position: 'absolute',
    top: -10,
    right: 24,
    zIndex: 2,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  recommendedBadgeText: {
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  periodToggleRow: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
  },
  periodToggleButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  periodToggleText: {
    fontSize: 15,
    lineHeight: 20,
  },
  savingsBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  savingsBadgeText: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
  },
  priceCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 18,
    alignItems: 'center',
    marginBottom: 4,
  },
  priceValue: {
    fontSize: 32,
    lineHeight: 36,
    marginBottom: 6,
  },
  priceCaption: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: 16,
    minHeight: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  primaryButtonText: {
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
  },
  sectionDivider: {
    height: 1,
    marginTop: 18,
    marginBottom: 18,
    marginHorizontal: -18,
  },
  featureHeading: {
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 12,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  featureText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 15,
    lineHeight: 22,
  },
  limitsLink: {
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  limitsLinkText: {
    fontSize: 15,
    lineHeight: 20,
    textDecorationLine: 'underline',
  },
  footer: {
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 4,
  },
  utilityLink: {
    paddingVertical: 6,
  },
  utilityLinkText: {
    fontSize: 14,
    lineHeight: 18,
    textDecorationLine: 'underline',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 18,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    marginBottom: 14,
    gap: 14,
  },
  legalPill: {
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  legalPillText: {
    fontSize: 14,
    lineHeight: 18,
  },
  disclaimer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  detailsLink: {
    alignSelf: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  detailsLinkText: {
    fontSize: 14,
    lineHeight: 20,
    textDecorationLine: 'underline',
  },
  bouncerSection: {
    marginTop: 18,
    marginBottom: 8,
    alignItems: 'center',
    width: '100%',
  },
  bouncerEyebrow: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  bouncerLink: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: 'center',
  },
  bouncerLinkList: {
    alignItems: 'center',
    gap: 2,
  },
  bouncerLinkText: {
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  detailsOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  detailsSheet: {
    maxHeight: '80%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 28,
  },
  detailsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  detailsLogo: {
    width: 100,
    height: 32,
    flexShrink: 1,
  },
  detailsCloseButton: {
    padding: 8,
  },
  detailsScroll: {
    flexGrow: 0,
  },
  detailsScrollContent: {
    paddingBottom: 8,
  },
  purchaseHeader: {
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  purchaseScroll: {
    flex: 1,
  },
  purchaseScrollContent: {
    paddingBottom: 40,
  },
});
