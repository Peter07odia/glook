import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { X, CheckCircle2 } from 'lucide-react-native';
import { Heading, AppText } from './Typography';
import { Button } from './Button';
import { colors } from '../../constants/colors';
import {
  SUBSCRIPTION_TIERS,
  SubscriptionTierKey,
} from '../../constants/subscriptions';
import PurchaseFlow from '../subscription/PurchaseFlow';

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
}

const PLAN_ORDER: SubscriptionTierKey[] = ['free', 'starter', 'creator_pro'];

const PLAN_BADGES: Partial<Record<SubscriptionTierKey, string>> = {
  starter: 'Most popular',
  creator_pro: 'Best value',
};

interface SubscriptionContentProps {
  currentTier: SubscriptionTierKey;
  introPeriodActive: boolean;
  usage: UsageSnapshot;
  onSelectPlan: (tier: SubscriptionTierKey) => void;
  onDismiss?: () => void;
  variant?: 'modal' | 'embedded';
}

const SubscriptionPlansContent: React.FC<SubscriptionContentProps> = ({
  currentTier,
  introPeriodActive,
  usage,
  onSelectPlan,
  onDismiss,
  variant = 'modal',
}) => {
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionTierKey>(currentTier);
  const [showPurchaseFlow, setShowPurchaseFlow] = useState(false);
  const isEmbedded = variant === 'embedded';

  useEffect(() => {
    setSelectedPlan(currentTier);
  }, [currentTier]);

  const selectedPlanConfig = SUBSCRIPTION_TIERS[selectedPlan];

  const priceLabel = useMemo(() => {
    return selectedPlanConfig.priceMonthlyUsd > 0
      ? `$${selectedPlanConfig.priceMonthlyUsd}/mo`
      : '$0/mo';
  }, [selectedPlanConfig.priceMonthlyUsd]);

  const allowanceSummary = useMemo(() => {
    const tryOns = `${selectedPlanConfig.monthlyTryOnCredits} try-ons/mo`;
    const videos =
      selectedPlanConfig.monthlyVideoCredits > 0
        ? ` · ${selectedPlanConfig.monthlyVideoCredits} videos`
        : '';
    return `${tryOns}${videos}`;
  }, [selectedPlanConfig]);

  const heroDescription = useMemo(() => {
    if (selectedPlan === 'free' && introPeriodActive) {
      return 'Intro month bonus credits included.';
    }
    return selectedPlanConfig.perks?.[0] ?? 'Tailored benefits included.';
  }, [introPeriodActive, selectedPlan, selectedPlanConfig.perks]);

  const currentUsageCopy = useMemo(() => {
    if (selectedPlan !== currentTier) {
      return null;
    }

    const parts = [`${usage.tryOnCreditsRemaining} try-ons left this month`];

    if (selectedPlanConfig.monthlyVideoCredits > 0) {
      parts.push(`${usage.videoCreditsRemaining} videos left`);
    }

    if (usage.usageResetLabel) {
      parts.push(`resets ${usage.usageResetLabel}`);
    }

    return parts.join(' · ');
  }, [selectedPlan, currentTier, usage, selectedPlanConfig.monthlyVideoCredits]);

  const handleViewFullPricing = useCallback(async () => {
    const url = 'https://colorsoflife.store/pricing?from=app_subscription';
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      }
    } catch (error) {
      console.error('Failed to open full pricing link', error);
    }
  }, []);

  const handleConfirm = useCallback(() => {
    // If selecting a paid tier different from current, show purchase flow
    if ((selectedPlan === 'starter' || selectedPlan === 'creator_pro') && selectedPlan !== currentTier) {
      setShowPurchaseFlow(true);
    } else {
      // For free tier or managing current plan, use existing behavior
      onSelectPlan(selectedPlan);
    }
  }, [onSelectPlan, selectedPlan, currentTier]);

  const handlePurchaseSuccess = useCallback((tier: SubscriptionTierKey) => {
    setShowPurchaseFlow(false);
    onSelectPlan(tier);
  }, [onSelectPlan]);

  const handlePurchaseError = useCallback((error: Error) => {
    console.error('Purchase failed:', error);
    setShowPurchaseFlow(false);
  }, []);

  const handlePurchaseCancel = useCallback(() => {
    setShowPurchaseFlow(false);
  }, []);

  const confirmLabel =
    selectedPlan === currentTier
      ? 'Manage current plan'
      : `Upgrade to ${selectedPlanConfig.name}`;

  const dismissLabel = isEmbedded ? 'Back to settings' : 'Not now';

  return (
    <View style={isEmbedded ? styles.embeddedContainer : styles.sheet}>
      {showPurchaseFlow ? (
        // Purchase Flow View
        <View style={styles.purchaseFlowContainer}>
          <LinearGradient
            colors={['#1f0b3a', '#0b0914']}
            style={styles.hero}
          >
            <TouchableOpacity
              onPress={handlePurchaseCancel}
              style={styles.closeButton}
              activeOpacity={0.7}
            >
              <X size={20} color={colors.white} />
            </TouchableOpacity>
            <AppText style={styles.heroEyebrow}>Complete Purchase</AppText>
            <Heading level={3} style={styles.heroTitle}>
              {selectedPlanConfig.name}
            </Heading>
          </LinearGradient>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <PurchaseFlow
              tier={selectedPlan as 'starter' | 'creator_pro'}
              onSuccess={handlePurchaseSuccess}
              onError={handlePurchaseError}
              onCancel={handlePurchaseCancel}
            />
          </ScrollView>
        </View>
      ) : (
        // Plan Selection View
        <>
          <LinearGradient
            colors={['#1f0b3a', '#0b0914']}
            style={styles.hero}
          >
            {!isEmbedded && (
              <TouchableOpacity
                onPress={onDismiss}
                style={styles.closeButton}
                activeOpacity={0.7}
              >
                <X size={20} color={colors.white} />
              </TouchableOpacity>
            )}

            <AppText style={styles.heroEyebrow}>Subscription</AppText>
            <View style={styles.heroTitleRow}>
              <Heading level={3} style={styles.heroTitle}>
                {selectedPlanConfig.name}
              </Heading>
              <AppText style={styles.heroPriceTag}>{priceLabel}</AppText>
            </View>
            <AppText style={styles.heroAllowance}>{allowanceSummary}</AppText>
            <AppText style={styles.heroSubtitle}>
              {heroDescription}
            </AppText>
            {currentUsageCopy && (
              <View style={styles.heroUsagePill}>
                <AppText style={styles.heroUsageText}>{currentUsageCopy}</AppText>
              </View>
            )}
          </LinearGradient>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
        <View style={styles.planSelector}>
          {PLAN_ORDER.map((tier) => {
            const config = SUBSCRIPTION_TIERS[tier];
            const isSelected = tier === selectedPlan;
            const isCurrent = tier === currentTier;
            const price =
              config.priceMonthlyUsd > 0 ? `$${config.priceMonthlyUsd}/mo` : '$0/mo';
            const badge = PLAN_BADGES[tier];

            return (
              <TouchableOpacity
                key={tier}
                style={[
                  styles.planCard,
                  isSelected && styles.planCardSelected,
                ]}
                activeOpacity={0.85}
                onPress={() => setSelectedPlan(tier)}
              >
                <View style={styles.planCardHeader}>
                  <AppText style={styles.planName}>{config.name}</AppText>
                  <AppText style={styles.planPrice}>{price}</AppText>
                </View>
                <AppText style={styles.planAllowance}>
                  {config.monthlyTryOnCredits} try-ons/mo
                  {config.monthlyVideoCredits > 0
                    ? ` · ${config.monthlyVideoCredits} videos`
                    : ''}
                </AppText>
                <AppText style={styles.planTagline}>
                  {config.perks?.[0] ?? 'Tailored benefits included.'}
                </AppText>
                <View style={styles.planFooter}>
                  {badge && (
                    <View style={styles.planBadge}>
                      <AppText style={styles.planBadgeText}>{badge}</AppText>
                    </View>
                  )}
                  {isCurrent && (
                    <View style={styles.currentBadge}>
                      <AppText style={styles.currentBadgeText}>Current</AppText>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.featuresSection}>
          <AppText style={styles.featuresTitle}>What’s included</AppText>
          {selectedPlanConfig.perks.map((perk) => (
            <View key={perk} style={styles.featureItem}>
              <CheckCircle2 size={18} color={colors.primary} />
              <AppText style={styles.featureText}>{perk}</AppText>
            </View>
          ))}
        </View>

        <TouchableOpacity
          onPress={handleViewFullPricing}
          style={styles.pricingLink}
          activeOpacity={0.7}
        >
          <AppText style={styles.pricingLinkText}>See full pricing</AppText>
        </TouchableOpacity>
      </ScrollView>

          <View style={[styles.footer, isEmbedded && styles.footerEmbedded]}>
            <Button
              title={confirmLabel}
              onPress={handleConfirm}
              variant="primary"
              size="md"
            />
            <TouchableOpacity
              onPress={onDismiss}
              style={styles.secondaryAction}
              activeOpacity={0.7}
            >
              <AppText style={styles.secondaryActionText}>{dismissLabel}</AppText>
            </TouchableOpacity>
          </View>
        </>
      )}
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
}) => {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <SubscriptionPlansContent
          currentTier={currentTier}
          introPeriodActive={introPeriodActive}
          usage={usage}
          onSelectPlan={onSelectPlan}
          onDismiss={onClose}
        />
      </View>
    </Modal>
  );
};

export default SubscriptionModal;
export { SubscriptionPlansContent };

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '92%',
    backgroundColor: colors.background.main,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  embeddedContainer: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  purchaseFlowContainer: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  hero: {
    paddingTop: 32,
    paddingHorizontal: 24,
    paddingBottom: 28,
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 8,
  },
  heroEyebrow: {
    color: 'rgba(255,255,255,0.65)',
    textTransform: 'uppercase',
    fontSize: 12,
    letterSpacing: 1.1,
    marginBottom: 6,
  },
  heroTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 12,
  },
  heroTitle: {
    color: colors.white,
    marginBottom: 0,
  },
  heroPriceTag: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '700',
  },
  heroAllowance: {
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 8,
    fontWeight: '600',
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    marginBottom: 16,
    lineHeight: 22,
  },
  heroUsagePill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroUsageText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 32,
  },
  planSelector: {
    marginBottom: 24,
  },
  planCard: {
    backgroundColor: colors.background.off,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(121,40,202,0.05)',
    marginBottom: 16,
  },
  planCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.background.main,
    shadowColor: colors.primary,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  planCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 6,
  },
  planName: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
  },
  planPrice: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.text.primary,
  },
  planTagline: {
    color: colors.text.secondary,
    marginTop: 6,
    marginBottom: 8,
  },
  planAllowance: {
    color: colors.text.primary,
    fontWeight: '500',
  },
  planFooter: {
    flexDirection: 'row',
    marginTop: 12,
  },
  planBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginRight: 8,
  },
  planBadgeText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  currentBadge: {
    backgroundColor: colors.background.off,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  currentBadgeText: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '600',
  },
  featuresSection: {
    marginTop: 32,
  },
  featuresTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  featureText: {
    flex: 1,
    color: colors.text.primary,
    marginLeft: 12,
  },
  pricingLink: {
    marginTop: 28,
    alignSelf: 'center',
  },
  pricingLinkText: {
    color: colors.primary,
    fontWeight: '600',
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 28,
  },
  footerEmbedded: {
    paddingBottom: 40,
  },
  secondaryAction: {
    alignSelf: 'center',
  },
  secondaryActionText: {
    color: colors.text.secondary,
    fontWeight: '500',
  },
});
