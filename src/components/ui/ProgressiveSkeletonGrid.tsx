import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import { colors } from '../../constants/colors';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 48) / 2;

interface ProgressiveSkeletonGridProps {
  count?: number;
  animationDelay?: number;
  shimmerEnabled?: boolean;
  staggerDelay?: number;
}

interface SkeletonCardProps {
  index: number;
  staggerDelay: number;
  shimmerEnabled: boolean;
}

function ProgressiveSkeletonCard({ 
  index, 
  staggerDelay, 
  shimmerEnabled 
}: SkeletonCardProps) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;
  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    // Staggered entrance animation
    const enterAnimation = Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        delay: index * staggerDelay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 600,
        delay: index * staggerDelay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    // Continuous pulse animation
    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.8,
          duration: 1200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.3,
          duration: 1200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    // Shimmer animation
    const shimmerAnimation = shimmerEnabled ? Animated.loop(
      Animated.timing(shimmerAnim, {
        toValue: 1,
        duration: 1500,
        delay: (index * staggerDelay) / 2, // Offset shimmer timing
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ) : null;

    // Start animations
    enterAnimation.start();
    
    const pulseTimeout = setTimeout(() => {
      pulseAnimation.start();
    }, index * staggerDelay + 300);

    const shimmerTimeout = setTimeout(() => {
      shimmerAnimation?.start();
    }, index * staggerDelay + 600);

    return () => {
      clearTimeout(pulseTimeout);
      clearTimeout(shimmerTimeout);
      pulseAnimation.stop();
      shimmerAnimation?.stop();
    };
  }, [index, staggerDelay, shimmerEnabled]);

  const shimmerTranslate = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-CARD_WIDTH, CARD_WIDTH * 2],
  });

  return (
    <Animated.View
      style={[
        styles.skeletonCard,
        {
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      {/* Image skeleton */}
      <View style={styles.imageContainer}>
        <Animated.View style={[styles.imageSkeleton, { opacity: pulseAnim }]} />
        
        {/* Shimmer overlay for image */}
        {shimmerEnabled && (
          <View style={styles.shimmerContainer}>
            <Animated.View
              style={[
                styles.shimmer,
                {
                  transform: [{ translateX: shimmerTranslate }],
                },
              ]}
            />
          </View>
        )}

        {/* Decorative elements that appear on real cards */}
        <View style={styles.decorativeElements}>
          {/* Source indicator skeleton */}
          <Animated.View style={[styles.sourceIndicator, { opacity: pulseAnim }]} />
          
          {/* Action buttons skeleton */}
          <View style={styles.actionButtons}>
            <Animated.View style={[styles.actionButton, { opacity: pulseAnim }]} />
            <Animated.View style={[styles.actionButton, { opacity: pulseAnim }]} />
            <Animated.View style={[styles.actionButton, { opacity: pulseAnim }]} />
          </View>
        </View>
      </View>

      {/* Content skeleton */}
      <View style={styles.contentContainer}>
        {/* Brand skeleton */}
        <Animated.View style={[styles.brandSkeleton, { opacity: pulseAnim }]} />
        
        {/* Title skeleton (2 lines) */}
        <View style={styles.titleContainer}>
          <Animated.View style={[styles.titleLine1, { opacity: pulseAnim }]} />
          <Animated.View style={[styles.titleLine2, { opacity: pulseAnim }]} />
        </View>
        
        {/* Price skeleton */}
        <Animated.View style={[styles.priceSkeleton, { opacity: pulseAnim }]} />
      </View>

      {/* Shimmer overlay for content */}
      {shimmerEnabled && (
        <View style={styles.contentShimmerContainer}>
          <Animated.View
            style={[
              styles.contentShimmer,
              {
                transform: [{ translateX: shimmerTranslate }],
              },
            ]}
          />
        </View>
      )}
    </Animated.View>
  );
}

export default function ProgressiveSkeletonGrid({
  count = 6,
  animationDelay = 100,
  shimmerEnabled = true,
  staggerDelay = 150,
}: ProgressiveSkeletonGridProps) {
  return (
    <View style={styles.container}>
      <View style={styles.grid}>
        {Array.from({ length: count }, (_, index) => (
          <ProgressiveSkeletonCard
            key={index}
            index={index}
            staggerDelay={staggerDelay}
            shimmerEnabled={shimmerEnabled}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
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
  imageContainer: {
    position: 'relative',
    height: 160,
  },
  imageSkeleton: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.background.off,
  },
  shimmerContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  shimmer: {
    width: CARD_WIDTH / 3,
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
    transform: [{ skewX: '-20deg' }],
  },
  decorativeElements: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sourceIndicator: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 40,
    height: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 4,
  },
  actionButtons: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    gap: 6,
  },
  actionButton: {
    width: 32,
    height: 32,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 16,
  },
  contentContainer: {
    padding: 12,
    gap: 8,
  },
  brandSkeleton: {
    width: CARD_WIDTH * 0.5,
    height: 12,
    backgroundColor: colors.background.off,
    borderRadius: 6,
  },
  titleContainer: {
    gap: 4,
  },
  titleLine1: {
    width: CARD_WIDTH * 0.85,
    height: 14,
    backgroundColor: colors.background.off,
    borderRadius: 7,
  },
  titleLine2: {
    width: CARD_WIDTH * 0.65,
    height: 14,
    backgroundColor: colors.background.off,
    borderRadius: 7,
  },
  priceSkeleton: {
    width: CARD_WIDTH * 0.4,
    height: 16,
    backgroundColor: colors.primaryLight,
    borderRadius: 8,
    marginTop: 4,
  },
  contentShimmerContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
    overflow: 'hidden',
  },
  contentShimmer: {
    width: CARD_WIDTH / 3,
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    transform: [{ skewX: '-20deg' }],
  },
});

export { ProgressiveSkeletonGrid };