import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  Image,
  ImageContentFit,
  ImageLoadEventData,
  ImageErrorEventData,
} from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  runOnJS,
} from 'react-native-reanimated';

interface ZoomableImageProps {
  uri: string;
  width: number;
  height: number;
  resizeMode?: ImageContentFit;
  minScale?: number;
  maxScale?: number;
  doubleTapScale?: number;
  onZoomChange?: (isZoomed: boolean) => void;
  /** Fires on a single tap, only after a double tap (zoom) has been ruled out. */
  onSingleTap?: () => void;
  resetKey?: string | number;
  onLoad?: (event: ImageLoadEventData) => void;
  onError?: (error: ImageErrorEventData) => void;
  // Low-res stand-in (e.g. the grid thumbnail already on disk) shown
  // instantly while the full-resolution image downloads.
  placeholderUri?: string | null;
}

const SPRING_CONFIG = { damping: 15, stiffness: 150, mass: 0.5 };

export default function ZoomableImage({
  uri,
  width: w,
  height: h,
  resizeMode = 'contain',
  minScale = 1,
  maxScale = 4,
  doubleTapScale = 2,
  onZoomChange,
  onSingleTap,
  resetKey,
  onLoad,
  onError,
  placeholderUri,
}: ZoomableImageProps) {
  const [isPanEnabled, setIsPanEnabled] = useState(false);
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const reportZoom = useCallback(
    (zoomed: boolean) => {
      setIsPanEnabled(zoomed);
      onZoomChange?.(zoomed);
    },
    [onZoomChange],
  );

  useEffect(() => {
    scale.value = 1;
    savedScale.value = 1;
    translateX.value = 0;
    translateY.value = 0;
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
    reportZoom(false);
  }, [reportZoom, resetKey]);

  const clampTranslate = (tx: number, ty: number, s: number) => {
    'worklet';
    const maxX = Math.max((w * (s - 1)) / 2, 0);
    const maxY = Math.max((h * (s - 1)) / 2, 0);
    return {
      x: Math.min(Math.max(tx, -maxX), maxX),
      y: Math.min(Math.max(ty, -maxY), maxY),
    };
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(
        Math.max(savedScale.value * e.scale, minScale * 0.5),
        maxScale,
      );
    })
    .onEnd(() => {
      if (scale.value < minScale) {
        scale.value = withSpring(minScale, SPRING_CONFIG);
        savedScale.value = minScale;
        translateX.value = withSpring(0, SPRING_CONFIG);
        translateY.value = withSpring(0, SPRING_CONFIG);
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
        runOnJS(reportZoom)(false);
      } else {
        savedScale.value = scale.value;
        const c = clampTranslate(translateX.value, translateY.value, scale.value);
        translateX.value = withSpring(c.x, SPRING_CONFIG);
        translateY.value = withSpring(c.y, SPRING_CONFIG);
        savedTranslateX.value = c.x;
        savedTranslateY.value = c.y;
        runOnJS(reportZoom)(scale.value > 1.01);
      }
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(300)
    .onEnd((e) => {
      if (scale.value > 1.01) {
        scale.value = withSpring(minScale, SPRING_CONFIG);
        savedScale.value = minScale;
        translateX.value = withSpring(0, SPRING_CONFIG);
        translateY.value = withSpring(0, SPRING_CONFIG);
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
        runOnJS(reportZoom)(false);
      } else {
        const focalX = e.x - w / 2;
        const focalY = e.y - h / 2;
        const tx = -focalX * (doubleTapScale - 1);
        const ty = -focalY * (doubleTapScale - 1);
        const c = clampTranslate(tx, ty, doubleTapScale);
        scale.value = withSpring(doubleTapScale, SPRING_CONFIG);
        savedScale.value = doubleTapScale;
        translateX.value = withSpring(c.x, SPRING_CONFIG);
        translateY.value = withSpring(c.y, SPRING_CONFIG);
        savedTranslateX.value = c.x;
        savedTranslateY.value = c.y;
        runOnJS(reportZoom)(true);
      }
    });

  const pan = Gesture.Pan()
    .enabled(isPanEnabled)
    .minDistance(10)
    .minPointers(1)
    .maxPointers(2)
    .onUpdate((e) => {
      if (savedScale.value > 1.01) {
        const c = clampTranslate(
          savedTranslateX.value + e.translationX,
          savedTranslateY.value + e.translationY,
          scale.value,
        );
        translateX.value = c.x;
        translateY.value = c.y;
      }
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const fireSingleTap = useCallback(() => onSingleTap?.(), [onSingleTap]);
  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .maxDuration(250)
    .onEnd((_e, success) => {
      if (success) runOnJS(fireSingleTap)();
    });

  // Exclusive order: a double tap (zoom) wins; a single tap only fires once
  // the double tap has failed, so zooming is unaffected.
  const composedGesture = Gesture.Simultaneous(
    pinch,
    Gesture.Exclusive(doubleTap, singleTap, pan),
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ] as const,
  }));

  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }}>
      <GestureDetector gesture={composedGesture}>
        <Animated.View style={[{ width: w, height: h }, animatedStyle]}>
          <Image
            source={{ uri }}
            style={{ width: w, height: h }}
            contentFit={resizeMode}
            cachePolicy="memory-disk"
            placeholder={placeholderUri ? { uri: placeholderUri } : undefined}
            placeholderContentFit={resizeMode}
            transition={80}
            onLoad={onLoad}
            onError={onError}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
