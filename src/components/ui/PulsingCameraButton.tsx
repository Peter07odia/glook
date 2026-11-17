import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Camera } from 'lucide-react-native';

interface PulsingCameraButtonProps {
  onPress: () => void;
  color: string;
  /** Pulse only while true (e.g. idle search bar); the icon stays static otherwise. */
  pulsing?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

const HALO_SIZE = 34;
const PULSE_DURATION_MS = 1600;

/**
 * Camera action with a soft radiating halo that invites photo search without
 * explanatory copy. Honors the OS "Reduce Motion" setting.
 */
export default function PulsingCameraButton({
  onPress,
  color,
  pulsing = true,
  accessibilityLabel,
  accessibilityHint,
}: PulsingCameraButtonProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => { if (mounted) setReduceMotion(enabled); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; sub.remove(); };
  }, []);

  const animate = pulsing && !reduceMotion;

  useEffect(() => {
    if (!animate) {
      progress.stopAnimation();
      progress.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: PULSE_DURATION_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(500),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, progress]);

  const haloStyle = {
    opacity: progress.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.35, 0] }),
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.55] }) }],
  };
  const iconStyle = {
    transform: [{ scale: progress.interpolate({ inputRange: [0, 0.2, 0.5, 1], outputRange: [1, 1.1, 1, 1] }) }],
  };

  return (
    <TouchableOpacity
      style={styles.button}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
    >
      <View style={styles.center} pointerEvents="none">
        <Animated.View style={[styles.halo, { backgroundColor: color }, haloStyle]} />
        <Animated.View style={iconStyle}>
          <Camera size={21} color={color} />
        </Animated.View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    width: HALO_SIZE,
    height: HALO_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
  },
});
