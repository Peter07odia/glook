import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import LottieView from 'lottie-react-native';
import { TRY_ON_LOADING_SEGMENTS, TRY_ON_LOADING_STILL_FRAME } from './tryOnLoadingModel';

const animation = require('../../../assets/animations/tryon-loading.json');

interface CompactLoadingAnimationProps {
  /** 0-1 estimate; omit to hide the progress line. */
  progress?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The try-on loading dot field at tile size (avatar creation and other small
 * waits). Plays the intro once, then loops; shows a still frame when Reduce
 * Motion is on or the animation cannot load.
 */
export function CompactLoadingAnimation({
  progress,
  accessibilityLabel = 'Loading',
  style,
  testID = 'compact-loading-animation',
}: CompactLoadingAnimationProps) {
  const player = useRef<LottieView>(null);
  // Start still until the accessibility setting is known.
  const [reduceMotion, setReduceMotion] = useState(true);
  const [introComplete, setIntroComplete] = useState(false);
  const [assetFailed, setAssetFailed] = useState(false);
  const staticFrame = reduceMotion || assetFailed;
  const segment = TRY_ON_LOADING_SEGMENTS[introComplete ? 'loop' : 'intro'];

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReduceMotion(value);
    }).catch(() => {
      if (active) setReduceMotion(false);
    });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      listener.remove();
    };
  }, []);

  const playSegment = useCallback(() => {
    if (staticFrame) {
      player.current?.pause();
      return;
    }
    player.current?.play(segment.start, segment.end);
  }, [staticFrame, segment]);

  useEffect(() => {
    playSegment();
  }, [playSegment]);

  const clamped = typeof progress === 'number' && Number.isFinite(progress)
    ? Math.min(1, Math.max(0, progress))
    : null;

  return (
    <View
      style={[styles.container, style]}
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={clamped === null ? undefined : { min: 0, max: 100, now: Math.floor(clamped * 100) }}
    >
      <LottieView
        ref={player}
        source={animation}
        style={styles.animation}
        resizeMode="cover"
        autoPlay={false}
        loop={!staticFrame && segment.loop}
        progress={staticFrame ? TRY_ON_LOADING_STILL_FRAME : undefined}
        onAnimationLoaded={playSegment}
        onAnimationFinish={cancelled => {
          if (!cancelled && !introComplete) setIntroComplete(true);
        }}
        onAnimationFailure={() => setAssetFailed(true)}
        testID={`${testID}-dots`}
      />
      {clamped !== null ? (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${clamped * 100}%` }]} testID={`${testID}-fill`} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden', backgroundColor: '#FAFAFA' },
  animation: { width: '100%', height: '100%' },
  track: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#E5E7E9',
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: 2, backgroundColor: '#333C47' },
});
