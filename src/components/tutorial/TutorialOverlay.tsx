import React, { useRef, useEffect, useState } from 'react';
import { Animated, Dimensions, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SPOTLIGHT_SIZE = 72;
// Number of tabs in TabNavigator (Discover · Chat · TryOn · Wardrobe · Profile).
// Keep in sync with src/navigation/TabNavigator.tsx — the spotlight is positioned
// by even tab-width division, so a wrong count drifts every spotlight.
const TAB_COUNT = 5;

interface TutorialOverlayProps {
  tabIndex: number | null; // null = no spotlight (welcome step)
}

/**
 * Full-screen dark overlay with an animated spotlight cutout over a tab icon.
 *
 * Uses a state-driven approach for layout (left/width) to avoid the
 * "style property not supported by native animated module" error, while
 * keeping opacity and transform on the native driver for smooth 60fps.
 */
export default function TutorialOverlay({ tabIndex }: TutorialOverlayProps) {
  const insets = useSafeAreaInsets();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const pulseScale = useRef(new Animated.Value(1)).current;

  // Track the current spotlight X position as plain state for layout,
  // animated via a JS-side listener for spring interpolation.
  const [spotlightCenterX, setSpotlightCenterX] = useState(SCREEN_WIDTH / 2);
  const spotlightXAnim = useRef(new Animated.Value(SCREEN_WIDTH / 2)).current;

  const tabBarHeight = 60 + Math.max(insets.bottom, 2);
  const tabWidth = SCREEN_WIDTH / TAB_COUNT;
  // Center on the icon+label area (top 56px of the tab bar, above safe area inset)
  const spotlightCenterY = SCREEN_HEIGHT - tabBarHeight + 30;

  // Listen to animated value and sync to state for layout props
  useEffect(() => {
    const listenerId = spotlightXAnim.addListener(({ value }) => {
      setSpotlightCenterX(value);
    });
    return () => spotlightXAnim.removeListener(listenerId);
  }, [spotlightXAnim]);

  // Animate spotlight position + visibility
  useEffect(() => {
    if (tabIndex === null) {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start();
      return;
    }

    const targetX = tabWidth * tabIndex + tabWidth / 2;

    Animated.parallel([
      Animated.spring(spotlightXAnim, {
        toValue: targetX,
        tension: 65,
        friction: 10,
        useNativeDriver: false, // drives layout via listener
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start();
  }, [tabIndex, tabWidth, spotlightXAnim, fadeAnim]);

  // Pulsing ring
  useEffect(() => {
    if (tabIndex === null) {
      pulseScale.setValue(1);
      return;
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseScale, {
          toValue: 1.08,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulseScale, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [tabIndex, pulseScale]);

  return (
    <View style={styles.container} pointerEvents="none">
      {/* Subtle dark overlay — no heavy shadow */}
      <View style={styles.overlay} />

      {/* Circular spotlight ring over the active tab */}
      {tabIndex !== null && (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: fadeAnim }]}>
          {/* Pulsing circular ring */}
          <Animated.View
            style={[
              styles.spotlightRing,
              {
                top: spotlightCenterY - SPOTLIGHT_SIZE / 2 - 3,
                left: spotlightCenterX - SPOTLIGHT_SIZE / 2 - 3,
                transform: [{ scale: pulseScale }],
              },
            ]}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  spotlightRing: {
    position: 'absolute',
    width: SPOTLIGHT_SIZE + 6,
    height: SPOTLIGHT_SIZE + 6,
    borderRadius: (SPOTLIGHT_SIZE + 6) / 2,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
});
