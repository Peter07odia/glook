import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Dimensions,
} from 'react-native';
import { colors } from '../../constants/colors';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 48) / 2;

interface SkeletonLoaderProps {
  width?: number;
  height?: number;
  borderRadius?: number;
}

function SkeletonLoader({
  width: propWidth = 100,
  height = 20,
  borderRadius = 4,
}: SkeletonLoaderProps) {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const animate = () => {
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.8,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 800,
          useNativeDriver: true,
        }),
      ]).start(() => animate());
    };

    animate();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        styles.skeleton,
        {
          width: propWidth,
          height,
          borderRadius,
          opacity,
        },
      ]}
    />
  );
}

function SkeletonCard() {
  return (
    <View style={styles.skeletonCard}>
      <View style={styles.skeletonImageContainer}>
        <SkeletonLoader width={CARD_WIDTH} height={160} borderRadius={8} />
      </View>
      <View style={styles.skeletonContent}>
        <SkeletonLoader width={CARD_WIDTH * 0.6} height={12} borderRadius={6} />
        <SkeletonLoader width={CARD_WIDTH * 0.8} height={14} borderRadius={7} />
        <SkeletonLoader width={CARD_WIDTH * 0.4} height={16} borderRadius={8} />
      </View>
    </View>
  );
}

function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <View style={styles.skeletonGrid}>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} />
      ))}
    </View>
  );
}

function SkeletonSearchSuggestion() {
  return (
    <View style={styles.skeletonSuggestion}>
      <SkeletonLoader width={16} height={16} borderRadius={8} />
      <SkeletonLoader width={width * 0.6} height={14} borderRadius={7} />
    </View>
  );
}

function SkeletonSearchSuggestions({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.skeletonSuggestionsContainer}>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonSearchSuggestion key={index} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: {
    backgroundColor: colors.background.off,
  },
  skeletonCard: {
    width: CARD_WIDTH,
    backgroundColor: colors.background.main,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  skeletonImageContainer: {
    height: 160,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.off,
  },
  skeletonContent: {
    padding: 12,
    gap: 8,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  skeletonSuggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
    gap: 12,
  },
  skeletonSuggestionsContainer: {
    backgroundColor: colors.background.main,
    borderRadius: 8,
    marginHorizontal: 16,
    marginTop: -8,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
});

export {
  SkeletonLoader,
  SkeletonCard,
  SkeletonGrid,
  SkeletonSearchSuggestion,
  SkeletonSearchSuggestions,
};