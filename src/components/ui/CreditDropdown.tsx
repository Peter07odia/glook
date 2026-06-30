import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
} from 'react-native';
import { Crown, Sparkles } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { SubscriptionTierKey } from '../../constants/subscriptions';

const { width: screenWidth } = Dimensions.get('window');

interface CreditPool {
  remaining: number;
  total: number;
}

interface CreditDropdownProps {
  visible: boolean;
  onClose: () => void;
  onViewDetails: () => void;
  tier: SubscriptionTierKey;
  tierName: string;
  tryOns: CreditPool;
  /** Omit (or pass total 0) to hide the row, e.g. tiers without variation/video credits. */
  variations?: CreditPool;
  videos?: CreditPool;
  resetDate?: string | null;
  position: { top: number; left: number };
}

/**
 * CreditDropdown - Small dropdown showing tier and credit status
 *
 * Features:
 * - Appears below crown button in ProfileScreen
 * - Shows tier name, remaining credits, reset date
 * - Color-coded credit status (green/yellow/red)
 * - Animated slide-down entrance
 * - Closes on outside tap or navigation
 */
export const CreditDropdown: React.FC<CreditDropdownProps> = ({
  visible,
  onClose,
  onViewDetails,
  tier,
  tierName,
  tryOns,
  variations,
  videos,
  resetDate,
  position,
}) => {
  // Animation values
  const slideAnim = useRef(new Animated.Value(-10)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Animate on mount
  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      // Reset animation values when hidden
      slideAnim.setValue(-10);
      fadeAnim.setValue(0);
    }
  }, [visible, slideAnim, fadeAnim]);

  if (!visible) return null;

  // Color-code a pool by how much is left (green → gold → orange-red → red).
  const getCreditColor = ({ remaining, total }: CreditPool): string => {
    if (remaining === 0) return colors.error; // Red
    const percentage = total > 0 ? remaining / total : 0;
    if (percentage < 0.2) return '#FF6F61'; // Orange-red
    if (percentage < 0.5) return '#FFD700'; // Gold/yellow
    return colors.success; // Green
  };

  // Render one labeled credit row; pools with no allotment (total === 0) are hidden.
  const renderRow = (pool: CreditPool | undefined, label: string) => {
    if (!pool || pool.total <= 0) return null;
    return (
      <Text style={[styles.creditsText, { color: getCreditColor(pool) }]}>
        {pool.remaining} / {pool.total} {label}
      </Text>
    );
  };

  // Get tier icon
  const getTierIcon = () => {
    const iconSize = 16;
    const iconColor = tier === 'pro' ? '#FFD700' : colors.primary;

    if (tier === 'free') {
      return <Sparkles size={iconSize} color={colors.text.secondary} />;
    }
    return <Crown size={iconSize} color={iconColor} />;
  };

  return (
    <>
      {/* Transparent backdrop for outside tap */}
      <TouchableOpacity
        style={styles.backdrop}
        activeOpacity={1}
        onPress={onClose}
      />

      {/* Dropdown Card */}
      <Animated.View
        style={[
          styles.dropdown,
          {
            top: position.top,
            left: position.left,
            transform: [{ translateY: slideAnim }],
            opacity: fadeAnim,
          },
        ]}
      >
        {/* Tier Header */}
        <View style={styles.tierHeader}>
          {getTierIcon()}
          <Text style={styles.tierName}>{tierName}</Text>
        </View>

        {/* Credits Status — one row per credit pool */}
        {renderRow(tryOns, 'try-ons')}
        {renderRow(variations, 'variations')}
        {renderRow(videos, 'AI videos')}

        {/* Reset Date */}
        {resetDate && (
          <Text style={styles.resetDate}>Resets {resetDate}</Text>
        )}

        {/* View Details Link */}
        <TouchableOpacity
          onPress={() => {
            onViewDetails();
            onClose();
          }}
          style={styles.detailsButton}
          activeOpacity={0.7}
        >
          <Text style={styles.detailsText}>View Details →</Text>
        </TouchableOpacity>
      </Animated.View>
    </>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    zIndex: 999,
  },
  dropdown: {
    position: 'absolute',
    width: 170,
    backgroundColor: colors.background.main,
    borderRadius: 12,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 1,
    borderColor: colors.border.light,
    zIndex: 1000,
  },
  tierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 6,
  },
  tierName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  creditsText: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  resetDate: {
    fontSize: 11,
    color: colors.text.secondary,
    marginBottom: 8,
  },
  detailsButton: {
    paddingVertical: 6,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border.light,
    marginTop: 4,
  },
  detailsText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
});
