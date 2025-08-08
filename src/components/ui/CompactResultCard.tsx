// Compact Result Card Component
// Optimized for 2x2 grid display with progressive loading

import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { colors } from '../../constants/colors';
import { UnifiedSearchResult } from '../../services/unifiedGoogleFirecrawlService';

interface CompactResultCardProps {
  result: UnifiedSearchResult;
  onPress?: () => void;
}

export const CompactResultCard: React.FC<CompactResultCardProps> = ({
  result,
  onPress
}) => {
  const getStatusColor = () => {
    switch (result.scrapingStatus) {
      case 'success':
        return colors.success;
      case 'ai_required':
        return colors.primary;
      case 'failed':
        return colors.error;
      case 'pending':
        return colors.warning;
      default:
        return colors.textSecondary;
    }
  };

  const getStatusIcon = () => {
    switch (result.scrapingStatus) {
      case 'success':
        return '✅';
      case 'ai_required':
        return '🤖';
      case 'failed':
        return '❌';
      case 'pending':
        return '⏳';
      case 'skipped':
        return '⏭️';
      default:
        return '🔍';
    }
  };

  const formatPrice = (price?: string) => {
    if (!price) return null;
    return price.length > 8 ? price.substring(0, 8) + '...' : price;
  };

  const formatTitle = (title: string) => {
    return title.length > 40 ? title.substring(0, 40) + '...' : title;
  };

  return (
    <TouchableOpacity
      style={[
        styles.card,
        result.isProduct && styles.productCard,
        result.scrapingStatus === 'success' && styles.enrichedCard
      ]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {/* Image Section */}
      <View style={styles.imageContainer}>
        {result.displayImage ? (
          <Image
            source={{ uri: result.displayImage }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.placeholderImage}>
            <Text style={styles.placeholderText}>
              {result.siteName?.charAt(0) || '?'}
            </Text>
          </View>
        )}
        
        {/* Status Badge */}
        <View style={[styles.statusBadge, { backgroundColor: getStatusColor() }]}>
          <Text style={styles.statusIcon}>{getStatusIcon()}</Text>
        </View>

        {/* Confidence Badge */}
        {result.isProduct && (
          <View style={styles.confidenceBadge}>
            <Text style={styles.confidenceText}>
              {Math.round(result.confidence * 100)}%
            </Text>
          </View>
        )}
      </View>

      {/* Content Section */}
      <View style={styles.content}>
        {/* Brand */}
        {result.displayBrand && (
          <Text style={styles.brand} numberOfLines={1}>
            {result.displayBrand}
          </Text>
        )}

        {/* Title */}
        <Text style={styles.title} numberOfLines={2}>
          {formatTitle(result.displayTitle)}
        </Text>

        {/* Price and Rating Row */}
        <View style={styles.bottomRow}>
          {result.displayPrice ? (
            <Text style={styles.price} numberOfLines={1}>
              {formatPrice(result.displayPrice)}
            </Text>
          ) : (
            <View style={styles.spacer} />
          )}

          {result.displayRating && (
            <View style={styles.ratingContainer}>
              <Text style={styles.rating}>
                ⭐ {result.displayRating.toFixed(1)}
              </Text>
            </View>
          )}
        </View>

        {/* Availability */}
        {result.displayAvailability && (
          <Text 
            style={[
              styles.availability,
              result.displayAvailability === 'In Stock' && styles.inStock,
              result.displayAvailability === 'Out of Stock' && styles.outOfStock
            ]} 
            numberOfLines={1}
          >
            {result.displayAvailability}
          </Text>
        )}

        {/* Cached Indicator */}
        {result.cached && (
          <View style={styles.cachedIndicator}>
            <Text style={styles.cachedText}>💾 Cached</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    marginBottom: 4,
  },
  productCard: {
    borderWidth: 1,
    borderColor: colors.primary + '30',
  },
  enrichedCard: {
    borderWidth: 2,
    borderColor: colors.success + '50',
    shadowColor: colors.success,
    shadowOpacity: 0.2,
  },

  // Image Section
  imageContainer: {
    position: 'relative',
    height: 120,
    backgroundColor: colors.surfaceVariant,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholderImage: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.surfaceVariant,
  },
  placeholderText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },

  // Status Badge
  statusBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusIcon: {
    fontSize: 12,
  },

  // Confidence Badge
  confidenceBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  confidenceText: {
    fontSize: 10,
    fontWeight: '600',
    color: 'white',
  },

  // Content Section
  content: {
    padding: 12,
    minHeight: 80,
  },
  brand: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  title: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
    lineHeight: 16,
    marginBottom: 8,
    minHeight: 32, // Ensure consistent height
  },

  // Bottom Row
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  price: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.success,
    flex: 1,
  },
  spacer: {
    flex: 1,
  },
  ratingContainer: {
    flexShrink: 0,
  },
  rating: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.warning,
  },

  // Availability
  availability: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 2,
  },
  inStock: {
    color: colors.success,
  },
  outOfStock: {
    color: colors.error,
  },

  // Cached Indicator
  cachedIndicator: {
    position: 'absolute',
    bottom: 4,
    right: 4,
  },
  cachedText: {
    fontSize: 8,
    color: colors.textSecondary,
    opacity: 0.7,
  },
});