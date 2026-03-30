import React, { useRef, useEffect } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useFeatureTip } from './useFeatureTip';
import { featureTips } from './featureTips';

interface FeatureTipProps {
  id: string;
}

/**
 * Tier 2 — a floating tooltip card that appears once when a user first
 * visits a screen. Renders on top of content but doesn't block interaction
 * with the rest of the screen.
 */
export default function FeatureTip({ id }: FeatureTipProps) {
  const { visible, dismiss } = useFeatureTip(id);
  const slideAnim = useRef(new Animated.Value(40)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const tip = featureTips[id];

  useEffect(() => {
    if (visible) {
      // Small delay so the screen content renders first
      const timer = setTimeout(() => {
        Animated.parallel([
          Animated.spring(slideAnim, {
            toValue: 0,
            tension: 65,
            friction: 10,
            useNativeDriver: true,
          }),
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 250,
            useNativeDriver: true,
          }),
        ]).start();
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [visible, slideAnim, fadeAnim]);

  if (!visible || !tip) return null;

  const positionStyle =
    tip.position === 'top'
      ? styles.posTop
      : tip.position === 'bottom'
        ? styles.posBottom
        : styles.posCenter;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        positionStyle,
        {
          opacity: fadeAnim,
          transform: [
            {
              translateY: tip.position === 'top'
                ? Animated.multiply(slideAnim, -1)
                : slideAnim,
            },
          ],
        },
      ]}
      pointerEvents="box-none"
    >
      <BlurView intensity={12} tint="light" style={styles.blur}>
        <View style={styles.card}>
          <Text style={styles.title}>{tip.title}</Text>
          <Text style={styles.body}>{tip.body}</Text>
          <TouchableOpacity
            onPress={dismiss}
            style={styles.dismissButton}
            activeOpacity={0.7}
          >
            <Text style={styles.dismissText}>Got it</Text>
          </TouchableOpacity>
        </View>
      </BlurView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 100,
  },
  posTop: {
    top: 120,
  },
  posBottom: {
    bottom: 120,
  },
  posCenter: {
    top: '40%',
  },
  blur: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    padding: 20,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 6,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: '#6B7280',
    marginBottom: 16,
  },
  dismissButton: {
    alignSelf: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#111827',
    borderRadius: 10,
  },
  dismissText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
