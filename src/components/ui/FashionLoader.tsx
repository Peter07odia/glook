import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Dimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../../constants/colors';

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
        <FashionLoader size={size} />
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