import React, { ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  EDGE_SWIPE_WIDTH,
  hasCrossedBackThreshold,
  requestBack,
  shouldTriggerBack,
  type BackGuard,
} from './edgeSwipeBackLogic';

interface EdgeSwipeBackProps {
  /** Closes the sheet or goes back one step. */
  onBack: () => void;
  enabled?: boolean;
  /**
   * Asked first when the sheet holds unsaved changes; it calls its argument
   * only if going back is fine (see confirmDiscardChanges).
   */
  guard?: BackGuard;
  /** Called each time the drag moves past the go-back distance (not when it moves back under it). */
  onThresholdCross?: () => void;
  /**
   * Slide the content off to the right before calling onBack (default). Pass
   * false when onBack moves within the sheet instead of closing it.
   */
  animateOut?: boolean;
  children: ReactNode;
}

const MAX_DIM = 0.15;
const OUT_DURATION_MS = 180;
// If the sheet is still open this long after onBack (it chose not to close), bring the content back.
const RESET_AFTER_MS = 700;
const SPRING = { damping: 20, stiffness: 180 };

/**
 * iOS-style "swipe right from the left edge to go back" for Modal screens and
 * sheets. Only a drag that starts within the left 24pt and moves right takes
 * part, so carousels, Swipeable rows and other horizontal gestures in the
 * middle of the screen are untouched.
 *
 * Has its own GestureHandlerRootView because gestures inside a React Native
 * Modal need one on Android.
 */
export default function EdgeSwipeBack({
  onBack,
  enabled = true,
  guard,
  onThresholdCross,
  animateOut = true,
  children,
}: EdgeSwipeBackProps) {
  const { width } = useWindowDimensions();
  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);
  const crossed = useSharedValue(false);

  const latest = useRef({ onBack, guard, onThresholdCross });
  latest.current = { onBack, guard, onThresholdCross };
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);

  const goBack = useCallback(() => {
    requestBack(latest.current.onBack, latest.current.guard);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => {
      resetTimer.current = null;
      translateX.value = withSpring(0, SPRING);
    }, RESET_AFTER_MS);
  }, [translateX]);

  const thresholdCrossed = useCallback(() => {
    // Haptic feedback plugs in here: the parent passes onThresholdCross
    // (e.g. a light expo-haptics impact) and it fires as the drag crosses the
    // go-back distance.
    latest.current.onThresholdCross?.();
  }, []);

  const hasGuard = Boolean(guard);

  const gesture = useMemo(() =>
    Gesture.Pan()
      .enabled(enabled)
      .maxPointers(1)
      .hitSlop({ left: 0, width: EDGE_SWIPE_WIDTH })
      .activeOffsetX(10)
      .failOffsetY([-15, 15])
      .onBegin((event) => {
        startX.value = event.absoluteX;
        crossed.value = false;
      })
      .onUpdate((event) => {
        const dx = Math.max(0, event.translationX);
        translateX.value = dx;
        const isPast = hasCrossedBackThreshold(dx, width);
        if (isPast !== crossed.value) {
          crossed.value = isPast;
          if (isPast) runOnJS(thresholdCrossed)();
        }
      })
      .onEnd((event, success) => {
        const back = success && shouldTriggerBack({
          startX: startX.value,
          dx: event.translationX,
          vx: event.velocityX,
          width,
        });
        if (back && !hasGuard && animateOut) {
          translateX.value = withTiming(width, { duration: OUT_DURATION_MS }, () => {
            runOnJS(goBack)();
          });
          return;
        }
        // Guarded ("Discard changes?" first) or staying in the sheet: settle back.
        translateX.value = withSpring(0, SPRING);
        if (back) runOnJS(goBack)();
      }),
  [animateOut, crossed, enabled, goBack, hasGuard, startX, thresholdCrossed, translateX, width]);

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const dimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, Math.max(width, 1)], [0, MAX_DIM], Extrapolation.CLAMP),
  }));

  return (
    <GestureHandlerRootView style={styles.fill}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.fill, contentStyle]}>
          {children}
          <Animated.View pointerEvents="none" style={[styles.dim, dimStyle]} />
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
});
