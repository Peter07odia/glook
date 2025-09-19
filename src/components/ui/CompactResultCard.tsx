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
  // Removed unused helper functions for clean TikTok-style grid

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
        
        {/* Status and confidence badges removed for clean TikTok-style grid */}
      </View>

      {/* Content section removed for clean TikTok-style grid */}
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
    height: 160,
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

  // Removed unused styles for TikTok-style clean grid
});