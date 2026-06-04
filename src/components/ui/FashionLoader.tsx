import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Dimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors } from '../../constants/colors';
import { buildProfileSkeletonRows } from './profileSkeletonLayout';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PRODUCT_CARD_WIDTH = (SCREEN_WIDTH - 32) / 2;
const PROFILE_GRID_PADDING = 4;
const PROFILE_GRID_GAP = 4;
const PROFILE_GRID_COLUMNS = 3;
const PROFILE_THUMB_SIZE = (
  SCREEN_WIDTH -
  PROFILE_GRID_PADDING * 2 -
  PROFILE_GRID_GAP * (PROFILE_GRID_COLUMNS - 1)
) / PROFILE_GRID_COLUMNS;
const PROFILE_THUMB_HEIGHT = PROFILE_THUMB_SIZE * 4 / 3;
const DISCOVER_CARD_WIDTH = (SCREEN_WIDTH - 16 * 2 - 10) / 2;

interface FashionLoaderProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function FashionLoader({ 
  size = 32, 
  color = colors.primary, 
  strokeWidth = 2 
}: FashionLoaderProps) {
  const spinValue = useRef(new Animated.Value(0)).current;
  const pulseValue = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Spinning animation
    const spinAnimation = Animated.loop(
      Animated.timing(spinValue, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      })
    );

    // Gentle pulse animation for the center dot
    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseValue, {
          toValue: 1.3,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(pulseValue, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );

    spinAnimation.start();
    pulseAnimation.start();

    return () => {
      spinAnimation.stop();
      pulseAnimation.stop();
    };
  }, []);

  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const radius = (size - strokeWidth) / 2;
  const centerX = size / 2;
  const centerY = size / 2;
  
  // Create a cute fashion-inspired loading pattern
  const circumference = 2 * Math.PI * radius;
  const dashArray = circumference * 0.7; // 70% of circle
  const dashOffset = circumference * 0.3; // 30% gap

  return (
    <Animated.View 
      style={[
        styles.container,
        { 
          transform: [{ rotate: spin }],
          width: size,
          height: size,
        }
      ]}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* Main spinning circle */}
        <Circle
          cx={centerX}
          cy={centerY}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${dashArray} ${circumference - dashArray}`}
          strokeLinecap="round"
          fill="none"
          opacity={0.8}
        />
        
        {/* Secondary accent circle */}
        <Circle
          cx={centerX}
          cy={centerY}
          r={radius * 0.7}
          stroke={color}
          strokeWidth={strokeWidth * 0.5}
          strokeDasharray={`${dashArray * 0.5} ${circumference * 0.5}`}
          strokeLinecap="round"
          fill="none"
          opacity={0.4}
        />
      </Svg>
      
      {/* Center pulsing dot */}
      <Animated.View
        style={[
          styles.centerDot,
          {
            backgroundColor: color,
            width: size * 0.15,
            height: size * 0.15,
            borderRadius: size * 0.075,
            transform: [{ scale: pulseValue }],
          }
        ]}
      />
    </Animated.View>
  );
}

export function AppSpinner(props: FashionLoaderProps) {
  return <FashionLoader {...props} />;
}

interface LoadingStateBlockProps {
  message?: string;
  children: React.ReactNode;
}

export function LoadingStateBlock({ message, children }: LoadingStateBlockProps) {
  return (
    <View style={skeletonStyles.block}>
      {message ? (
        <View style={skeletonStyles.messageRow}>
          <AppSpinner size={34} />
          <Animated.Text style={skeletonStyles.messageText}>
            {message}
          </Animated.Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function DiscoverMasonrySkeleton() {
  const leftHeights = [210, 260, 190];
  const rightHeights = [250, 200, 235];

  return (
    <View style={skeletonStyles.discoverRow}>
      {[leftHeights, rightHeights].map((column, columnIndex) => (
        <View key={`discover-skeleton-column-${columnIndex}`} style={skeletonStyles.discoverColumn}>
          {column.map((height, index) => (
            <View key={`discover-skeleton-${columnIndex}-${index}`} style={skeletonStyles.discoverCard}>
              <View style={[skeletonStyles.skeletonSurface, { height }]} />
              <View style={skeletonStyles.captionLine} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function ProductGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View style={skeletonStyles.productGrid}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={`product-grid-skeleton-${index}`} style={skeletonStyles.productCard}>
          <View style={skeletonStyles.productImageBlock} />
          <View style={skeletonStyles.productTextOverlay}>
            <View style={skeletonStyles.productLineSmall} />
            <View style={skeletonStyles.productLineLarge} />
            <View style={skeletonStyles.productLinePrice} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ProfileThumbnailGridSkeleton({ count = 9 }: { count?: number }) {
  const rows = buildProfileSkeletonRows(count, PROFILE_GRID_COLUMNS);

  return (
    <View style={skeletonStyles.profileGrid}>
      {rows.map((row, rowIndex) => (
        <View key={`profile-thumbnail-skeleton-row-${rowIndex}`} style={skeletonStyles.profileRow}>
          {row.map((index) => (
            <View key={`profile-thumbnail-skeleton-${index}`} style={skeletonStyles.profileThumb} />
          ))}
          {row.length < PROFILE_GRID_COLUMNS
            ? Array.from({ length: PROFILE_GRID_COLUMNS - row.length }).map((_, spacerIndex) => (
              <View
                key={`profile-thumbnail-skeleton-spacer-${rowIndex}-${spacerIndex}`}
                style={skeletonStyles.profileThumbSpacer}
              />
            ))
            : null}
        </View>
      ))}
    </View>
  );
}

// Loading overlay component for modal transitions
interface LoadingOverlayProps {
  visible: boolean;
  message?: string;
  size?: number;
}

export function LoadingOverlay({ 
  visible, 
  message = "Loading details...", 
  size = 40 
}: LoadingOverlayProps) {
  const fadeValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.timing(fadeValue, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(fadeValue, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }).start();
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <Animated.View style={[styles.overlay, { opacity: fadeValue }]}>
      <View style={styles.loadingCard}>
        <AppSpinner size={size} />
        {message && (
          <View style={styles.messageContainer}>
            <Animated.Text style={styles.loadingMessage}>
              {message}
            </Animated.Text>
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  centerDot: {
    position: 'absolute',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  loadingCard: {
    backgroundColor: colors.background.main,
    paddingHorizontal: 32,
    paddingVertical: 24,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  messageContainer: {
    marginTop: 16,
  },
  loadingMessage: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    fontWeight: '500',
  },
});

const skeletonStyles = StyleSheet.create({
  block: {
    width: '100%',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 18,
  },
  messageText: {
    color: colors.text.secondary,
    fontSize: 14,
    fontWeight: '600',
  },
  skeletonSurface: {
    width: '100%',
    borderRadius: 18,
    backgroundColor: 'rgba(17,24,39,0.06)',
  },
  discoverRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  discoverColumn: {
    width: DISCOVER_CARD_WIDTH,
  },
  discoverCard: {
    width: DISCOVER_CARD_WIDTH,
    marginBottom: 10,
  },
  captionLine: {
    width: '74%',
    height: 9,
    borderRadius: 5,
    backgroundColor: 'rgba(17,24,39,0.05)',
    marginTop: 8,
    marginHorizontal: 4,
  },
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 8,
    gap: 8,
  },
  productCard: {
    width: PRODUCT_CARD_WIDTH,
    height: 320,
    borderRadius: 20,
    marginBottom: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(17,24,39,0.04)',
    justifyContent: 'flex-end',
  },
  productImageBlock: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(17,24,39,0.05)',
  },
  productTextOverlay: {
    padding: 12,
    gap: 7,
  },
  productLineSmall: {
    width: '42%',
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(17,24,39,0.08)',
  },
  productLineLarge: {
    width: '78%',
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(17,24,39,0.08)',
  },
  productLinePrice: {
    width: '34%',
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(17,24,39,0.08)',
  },
  profileGrid: {
    padding: PROFILE_GRID_PADDING,
    gap: PROFILE_GRID_GAP,
  },
  profileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  profileThumb: {
    width: PROFILE_THUMB_SIZE,
    height: PROFILE_THUMB_HEIGHT,
    backgroundColor: 'rgba(17,24,39,0.06)',
    borderRadius: 4,
  },
  profileThumbSpacer: {
    width: PROFILE_THUMB_SIZE,
    height: PROFILE_THUMB_HEIGHT,
  },
});
