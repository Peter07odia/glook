import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Crown, Sparkles } from 'lucide-react-native';
import { useUsageBalance } from '../../hooks/useUsageBalance';
import { colors } from '../../constants/colors';

interface CreditBadgeProps {
  /**
   * Callback when badge is tapped (typically opens subscription modal)
   */
  onPress?: () => void;

  /**
   * Compact mode shows only icon + number (for tight spaces)
   */
  compact?: boolean;

  /**
   * Show video credits instead of try-on credits
   */
  showVideoCredits?: boolean;
}

/**
 * CreditBadge - Displays user's remaining credits with color-coded status
 *
 * Features:
 * - Color-coded status: Green (>50%), Yellow (20-50%), Red (<20%), Gray (0%)
 * - Tap to open subscription upgrade modal
 * - Auto-refreshes when credits change
 * - Shows different icons for different tiers
 *
 * Usage:
 * ```tsx
 * // In TabNavigator header
 * <CreditBadge onPress={() => setShowSubscriptionModal(true)} />
 *
 * // Compact mode for tight spaces
 * <CreditBadge compact onPress={() => setShowSubscriptionModal(true)} />
 *
 * // Show video credits
 * <CreditBadge showVideoCredits onPress={() => setShowSubscriptionModal(true)} />
 * ```
 */
export const CreditBadge: React.FC<CreditBadgeProps> = ({
  onPress,
  compact = false,
  showVideoCredits = false,
}) => {
  const { data, loading } = useUsageBalance();

  // Don't render if loading or no data
  if (loading || !data) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  // Determine which credits to display
  const creditsRemaining = showVideoCredits
    ? data.videoCreditsRemaining
    : data.tryOnCreditsRemaining;

  const creditsTotal = showVideoCredits
    ? data.videoCreditsTotal
    : data.tryOnCreditsTotal;

  const creditType = showVideoCredits ? 'videos' : 'try-ons';

  // Determine icon based on tier and status
  const Icon = data.subscriptionTier === 'creator_pro' ? Crown : Sparkles;

  // Determine badge color based on status
  const badgeColor = data.statusColor;
  const textColor = data.status === 'exhausted' ? colors.white : colors.text.primary;

  // Compact mode: Just icon + number
  if (compact) {
    return (
      <TouchableOpacity
        style={[styles.compactContainer, { borderColor: badgeColor }]}
        onPress={onPress}
        activeOpacity={0.7}
      >
        <Icon size={14} color={badgeColor} strokeWidth={2.5} />
        <Text style={[styles.compactText, { color: textColor }]}>
          {creditsRemaining}
        </Text>
      </TouchableOpacity>
    );
  }

  // Full mode: Icon + "X/Y try-ons"
  return (
    <TouchableOpacity
      style={[styles.badge, { borderColor: badgeColor, backgroundColor: getBadgeBackground(data.status) }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.badgeContent}>
        <Icon size={16} color={badgeColor} strokeWidth={2.5} />
        <Text style={[styles.badgeText, { color: textColor }]}>
          {creditsRemaining}/{creditsTotal}
        </Text>
        <Text style={[styles.badgeLabel, { color: textColor, opacity: 0.7 }]}>
          {creditType}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

/**
 * Get background color based on status
 */
function getBadgeBackground(status: 'healthy' | 'warning' | 'critical' | 'exhausted'): string {
  switch (status) {
    case 'exhausted':
      return '#FF3B30'; // colors.error (solid red)
    case 'critical':
      return '#FFF5F5'; // Very light red tint
    case 'warning':
      return '#FFFBF0'; // Very light yellow tint
    case 'healthy':
      return '#F0FFF4'; // Very light green tint
    default:
      return colors.white;
  }
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Compact mode styles
  compactContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1.5,
    backgroundColor: colors.white,
    gap: 4,
  },
  compactText: {
    fontSize: 14,
    fontWeight: '700',
  },

  // Full badge styles
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  badgeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  badgeLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
});
