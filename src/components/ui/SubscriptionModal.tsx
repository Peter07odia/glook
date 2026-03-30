import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
  SUBSCRIPTION_TIERS,
  SubscriptionTierKey,
} from '../../constants/subscriptions';
import { useAppleIAP } from '../../hooks/useAppleIAP';
import PurchaseFlow from '../subscription/PurchaseFlow';
import {
  getProductIdForTier,
  openSubscriptionManagement,
} from '../../services/payments/appleIAPService';

const TERMS_URL = 'https://glook.store/terms.html';
const PRIVACY_URL = 'https://glook.store/privacy.html';

type PaidTier = Extract<SubscriptionTierKey, 'starter' | 'creator_pro'>;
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

interface PlanSectionDescriptor {
  tier: PaidTier;
  subtitle: string;
  featureHeading: string;
  valueLine: string;
  featureBullets: string[];
}

interface PlanSectionProps {
  descriptor: PlanSectionDescriptor;
  currentTier: SubscriptionTierKey;
  selected: boolean;
  priceLabel: string;
  buttonLabel: string;
  buttonDisabled: boolean;
  busy: boolean;
  onPressPriceCard: () => void;
  onPressButton: () => void;
  onPressLimits: () => void;
  fonts: ReturnType<typeof useEntryTheme>['fonts'];
  theme: PaywallTheme;
}

function formatUsdPrice(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function getPlanSections(): PlanSectionDescriptor[] {
  const starterConfig = SUBSCRIPTION_TIERS.starter;
  const creatorConfig = SUBSCRIPTION_TIERS.creator_pro;

  return [
    {
      tier: 'starter',
      subtitle: 'For everyday styling and regular try-ons',
      featureHeading: 'What you unlock:',
      valueLine: `${starterConfig.monthlyTryOnCredits} try-ons every month`,
      featureBullets: [
        `${starterConfig.monthlyVideoCredits} video generations each month`,
        ...starterConfig.perks,
      ],
    },
    {
      tier: 'creator_pro',
      subtitle: 'For higher-volume creative work and faster output',
      featureHeading: `Everything in ${starterConfig.name}, plus:`,
      valueLine: `${creatorConfig.monthlyTryOnCredits} try-ons every month`,
      featureBullets: [
        `${creatorConfig.monthlyVideoCredits} video generations each month`,
        ...creatorConfig.perks,
      ],
    },
  ];
}

function getPriceLabel(
  tier: PaidTier,
  products: ProductOrSubscription[],
): string {
  const productId = getProductIdForTier(tier);
  const product = products.find((entry) => entry.id === productId);
  return product?.displayPrice ?? formatUsdPrice(SUBSCRIPTION_TIERS[tier].priceMonthlyUsd);
}

const PlanSection: React.FC<PlanSectionProps> = ({
  descriptor,
  currentTier,
  selected,
  priceLabel,
  buttonLabel,
  buttonDisabled,
  busy,
  onPressPriceCard,
  onPressButton,
  onPressLimits,
  fonts,
  theme,
}) => {
  const config = SUBSCRIPTION_TIERS[descriptor.tier];
  const isCurrent = currentTier === descriptor.tier;

  return (
    <View
      style={[
        styles.planSection,
        selected ? styles.planSectionSelected : null,
        {
          backgroundColor: selected ? theme.accentBg : theme.card,
          borderColor: selected ? theme.accentBorder : theme.cardBorder,
          shadowColor: theme.text,
        },
      ]}
    >
      <View style={styles.planHeaderRow}>
        <Text
          style={[
            styles.planTitle,
            { fontFamily: fonts.displayStrong, color: theme.text },
          ]}
        >
          {config.name}
        </Text>
        {isCurrent ? (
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
        ) : null}
      </View>

      <Text
        style={[
          styles.planSubtitle,
          { fontFamily: fonts.bodyStrong, color: theme.body },
        ]}
      >
        {descriptor.subtitle}
      </Text>

      <TouchableOpacity
        activeOpacity={0.88}
        onPress={onPressPriceCard}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={`${config.name} plan`}
        accessibilityHint={`Select the ${config.name} monthly subscription`}
        style={[
          styles.priceCard,
          selected ? styles.priceCardSelected : null,
          {
            backgroundColor: selected ? theme.accentContrast : theme.card,
            borderColor: selected ? theme.accentBorder : theme.cardBorder,
          },
        ]}
      >
        <View
          style={[
            styles.radioOuter,
            selected ? styles.radioOuterSelected : null,
            {
              backgroundColor: selected ? theme.accentText : 'transparent',
              borderColor: selected ? theme.accentText : theme.cardBorder,
            },
          ]}
        >
          {selected ? (
            <View
              style={[styles.radioInner, { backgroundColor: theme.accentContrast }]}
            />
          ) : null}
        </View>

        <Text
          style={[
            styles.priceValue,
            { fontFamily: fonts.bodyStrong, color: theme.text },
          ]}
        >
          {priceLabel}
        </Text>
        <Text
          style={[
            styles.priceCaption,
            { fontFamily: fonts.bodyMedium, color: theme.text },
          ]}
        >
          Billed monthly
        </Text>
        <Text
          style={[
            styles.priceSupportCopy,
            { fontFamily: fonts.body, color: theme.body },
          ]}
        >
          {descriptor.valueLine}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        activeOpacity={0.86}
        onPress={onPressButton}
        disabled={buttonDisabled}
        style={[
          styles.primaryButton,
          {
            backgroundColor: buttonDisabled ? theme.buttonDisabled : theme.button,
          },
        ]}
      >
        <Text
          style={[
            styles.primaryButtonText,
            { fontFamily: fonts.bodyStrong, color: theme.accentContrast },
          ]}
        >
          {busy ? 'Processing…' : buttonLabel}
        </Text>
      </TouchableOpacity>

      <View style={[styles.sectionDivider, { backgroundColor: theme.divider }]} />

      <Text
        style={[
          styles.featureHeading,
          { fontFamily: fonts.bodyStrong, color: theme.text },
        ]}
      >
        {descriptor.featureHeading}
      </Text>

      {descriptor.featureBullets.map((item) => (
        <View key={`${descriptor.tier}-${item}`} style={styles.featureRow}>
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

      <TouchableOpacity
        activeOpacity={0.7}
        onPress={onPressLimits}
        style={styles.limitsLink}
      >
        <Text
          style={[
            styles.limitsLinkText,
            { fontFamily: fonts.bodyMedium, color: theme.muted },
          ]}
        >
          Limits apply
        </Text>
      </TouchableOpacity>
    </View>
  );
};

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
  const [selectedPlan, setSelectedPlan] = useState<PaidTier>(
    currentTier === 'creator_pro' ? 'creator_pro' : 'starter',
  );
  const [showPurchaseFlow, setShowPurchaseFlow] = useState(false);
  const planSections = useMemo(() => getPlanSections(), []);

  useEffect(() => {
    if (currentTier === 'creator_pro') {
      setSelectedPlan('creator_pro');
      return;
    }

    setSelectedPlan('starter');
  }, [currentTier]);

  const handlePurchaseSuccess = useCallback(
    async (_tier: SubscriptionTierKey) => {
      setShowPurchaseFlow(false);
      await onSubscriptionUpdated?.();
      onDismiss?.();
    },
    [onDismiss, onSubscriptionUpdated],
  );

  const handlePurchaseError = useCallback((error: Error) => {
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

  const currentUsageCopy = useMemo(() => {
    const parts: string[] = [];

    if (currentTier === 'free' && introPeriodActive) {
      parts.push('Intro period active');
    }

    parts.push(`${usage.tryOnCreditsRemaining} try-ons left`);

    if (usage.videoCreditsTotal > 0) {
      parts.push(`${usage.videoCreditsRemaining} videos left`);
    }

    if (usage.usageResetLabel) {
      parts.push(`resets ${usage.usageResetLabel}`);
    }

    return parts.join(' · ');
  }, [currentTier, introPeriodActive, usage]);

  const priceLabels = useMemo(
    () => ({
      starter: getPriceLabel('starter', iapProducts),
      creator_pro: getPriceLabel('creator_pro', iapProducts),
    }),
    [iapProducts],
  );

  const handleOpenLimits = useCallback((tier: PaidTier) => {
    Alert.alert('Limits apply', SUBSCRIPTION_TIERS[tier].fairUseCopy);
  }, []);

  const handlePrimaryAction = useCallback(
    async (tier: PaidTier) => {
      setSelectedPlan(tier);

      if (tier === currentTier) {
        if (Platform.OS === 'ios') {
          await openSubscriptionManagement();
          return;
        }

        onSelectPlan(tier);
        return;
      }

      if (Platform.OS === 'ios') {
        await iapBuy(tier);
        return;
      }

      setShowPurchaseFlow(true);
    },
    [currentTier, iapBuy, onSelectPlan],
  );

  const handleRestorePurchases = useCallback(async () => {
    await iapRestore();
    await onSubscriptionUpdated?.();
  }, [iapRestore, onSubscriptionUpdated]);

  const isPurchaseReady = useCallback(
    (tier: PaidTier) => {
      if (Platform.OS !== 'ios') {
        return true;
      }

      if (currentTier === tier) {
        return true;
      }

      return Boolean(iapAvailable && iapProducts.find((entry) => entry.id === getProductIdForTier(tier)));
    },
    [currentTier, iapAvailable, iapProducts],
  );

  if (showPurchaseFlow && Platform.OS !== 'ios') {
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
            Finish checkout for {brand.name} {SUBSCRIPTION_TIERS[selectedPlan].name}
          </Text>
        </View>

        <ScrollView
          style={styles.purchaseScroll}
          contentContainerStyle={styles.purchaseScrollContent}
          showsVerticalScrollIndicator={false}
        >
          <PurchaseFlow
            tier={selectedPlan}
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
      <View style={[styles.heroGlow, { backgroundColor: theme.glow }]} />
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

        <View style={styles.hero}>
          <Text
            style={[
              styles.heroEyebrow,
              { fontFamily: fonts.bodyStrong, color: palette.mutedMetallic },
            ]}
          >
            {brand.name} membership
          </Text>
          <Text
            style={[
              styles.heroTitle,
              { fontFamily: fonts.displayStrong, color: theme.text },
            ]}
          >
            Get more {brand.name}
          </Text>
          <Text
            style={[
              styles.heroSubtitle,
              { fontFamily: fonts.bodyMedium, color: theme.body },
            ]}
          >
            Choose the plan that&apos;s right for you
          </Text>
          <View
            style={[
              styles.usagePill,
              {
                backgroundColor: theme.card,
                borderColor: theme.cardBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.usagePillText,
                { fontFamily: fonts.bodyStrong, color: theme.body },
              ]}
            >
              {currentUsageCopy}
            </Text>
          </View>
        </View>

        <View style={styles.sectionStack}>
          {planSections.map((descriptor) => {
            const tier = descriptor.tier;
            const busy = iapPurchasing && selectedPlan === tier;
            const buttonLabel =
              currentTier === tier
                ? 'Manage current plan'
                : Platform.OS === 'ios'
                  ? `Get ${SUBSCRIPTION_TIERS[tier].name} plan`
                  : 'Continue to purchase';

            return (
              <PlanSection
                key={tier}
                descriptor={descriptor}
                currentTier={currentTier}
                selected={selectedPlan === tier}
                priceLabel={priceLabels[tier]}
                buttonLabel={buttonLabel}
                buttonDisabled={busy || iapLoading || !isPurchaseReady(tier)}
                busy={busy}
                onPressPriceCard={() => setSelectedPlan(tier)}
                onPressButton={() => {
                  void handlePrimaryAction(tier);
                }}
                onPressLimits={() => handleOpenLimits(tier)}
                fonts={fonts}
                theme={theme}
              />
            );
          })}
        </View>

        <View style={styles.footer}>
          {Platform.OS === 'ios' ? (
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
                  {iapLoading ? 'Loading App Store products…' : 'Restore Purchases'}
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
                      Retry App Store Products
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

          {Platform.OS === 'ios' ? (
            <Text
              style={[
                styles.disclaimer,
                { fontFamily: fonts.body, color: theme.muted },
              ]}
            >
              Cancel anytime in Settings &gt; Apple Account at least a day before
              each renewal date. Plans renew automatically until cancelled.
            </Text>
          ) : null}
        </View>
      </ScrollView>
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
  heroGlow: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 999,
    top: -84,
    right: -34,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
  },
  closeButton: {
    alignSelf: 'flex-start',
    marginBottom: 28,
    padding: 8,
    marginLeft: 2,
  },
  hero: {
    alignItems: 'center',
    paddingHorizontal: 18,
    marginBottom: 26,
  },
  heroEyebrow: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 10,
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
  usagePill: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  usagePillText: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  sectionStack: {
    gap: 20,
  },
  planSection: {
    borderRadius: 26,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 18,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.08,
    shadowRadius: 28,
    elevation: 6,
  },
  planSectionSelected: {
    borderWidth: 2,
    elevation: 10,
    shadowOpacity: 0.14,
  },
  planHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  planTitle: {
    fontSize: 30,
    lineHeight: 34,
    flexShrink: 1,
    marginRight: 12,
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
  planSubtitle: {
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 16,
  },
  priceCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 16,
    minHeight: 168,
  },
  priceCardSelected: {
    borderWidth: 2,
  },
  radioOuter: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
    borderWidth: 2,
  },
  radioOuterSelected: {
    borderWidth: 0,
  },
  radioInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  priceValue: {
    fontSize: 30,
    lineHeight: 34,
    marginBottom: 6,
  },
  priceCaption: {
    fontSize: 18,
    lineHeight: 22,
    marginBottom: 8,
  },
  priceSupportCopy: {
    fontSize: 15,
    lineHeight: 21,
  },
  primaryButton: {
    marginTop: 16,
    minHeight: 84,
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
