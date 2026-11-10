import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle,
} from 'react-native';
import LottieView from 'lottie-react-native';
import { X } from 'lucide-react-native';
import {
  getTryOnLoadingPercentage, TRY_ON_LOADING_SEGMENTS, TRY_ON_LOADING_STILL_FRAME,
  type TryOnLoadingPresentation, type TryOnLoadingSession,
} from './tryOnLoadingModel';
import { useTryOnLoadingPresentation } from './useTryOnLoadingPresentation';
import { TryOnLoadingStatus } from './TryOnLoadingStatus';

const animation = require('../../../assets/animations/tryon-loading.json');

export interface TryOnLoadingOverlayProps extends TryOnLoadingPresentation {
  visible: boolean;
  frameStyle?: StyleProp<ViewStyle>;
  reduceMotion: boolean;
  onMinimize: () => void;
  onFinish: () => void;
  minimizeLabel?: string;
}

/** Lives over the canvas image, leaving the surrounding screen and tabs available. */
export function TryOnLoadingOverlay({
  visible, progress, state, message, activeItem, frameStyle, reduceMotion, onMinimize, onFinish, minimizeLabel = 'Minimize try-on progress',
}: TryOnLoadingOverlayProps) {
  const player = useRef<LottieView>(null);
  const [introComplete, setIntroComplete] = useState(false);
  const [assetFailed, setAssetFailed] = useState(false);
  const fill = useRef(new Animated.Value(0)).current;
  const [barWidth, setBarWidth] = useState(0);
  const finished = useRef(false);
  const finishCallback = useRef(onFinish);
  finishCallback.current = onFinish;
  const revealOpacity = useRef(new Animated.Value(1)).current;
  const staticFrame = reduceMotion || state === 'background' || assetFailed;
  const segmentName = state === 'done' ? 'finish'
    : state === 'slow' || state === 'saving' ? 'loop_slow' : introComplete ? 'loop' : 'intro';
  const segment = TRY_ON_LOADING_SEGMENTS[segmentName];

  const playSegment = useCallback(() => {
    if (!visible || staticFrame || state === 'failed') { player.current?.pause(); return; }
    player.current?.play(segment.start, segment.end);
  }, [visible, staticFrame, state, segment]);

  useEffect(() => {
    if (!visible) { setIntroComplete(false); finished.current = false; player.current?.pause(); }
    else playSegment();
  }, [visible, playSegment]);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    finishCallback.current();
  }, []);

  useEffect(() => {
    if (visible && state === 'done' && staticFrame) finish();
  }, [visible, state, staticFrame, finish]);

  useEffect(() => {
    if (!visible || state !== 'done') { revealOpacity.setValue(1); return; }
    if (reduceMotion) return;
    const reveal = Animated.timing(revealOpacity, { toValue: 0, duration: 600, useNativeDriver: true });
    reveal.start(({ finished }) => { if (finished) finish(); });
    return () => reveal.stop();
  }, [visible, state, reduceMotion, revealOpacity, finish]);

  useEffect(() => {
    if (!visible || state !== 'done' || staticFrame) return;
    // A missing native animation callback must never hide an already-ready photo.
    const timer = setTimeout(finish, 750);
    return () => clearTimeout(timer);
  }, [visible, state, staticFrame, finish]);

  const handleAnimationFinish = useCallback((cancelled: boolean) => {
    if (cancelled) return;
    if (state === 'done') finish();
    else if (segmentName === 'intro') setIntroComplete(true);
  }, [state, segmentName, finish]);
  const handleAnimationFailure = useCallback(() => setAssetFailed(true), []);

  useEffect(() => {
    const target = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
    if (reduceMotion) { fill.setValue(target); return; }
    const transition = Animated.timing(fill, { toValue: target, duration: state === 'done' ? 180 : 120, useNativeDriver: true });
    transition.start();
    return () => transition.stop();
  }, [fill, progress, reduceMotion, state]);

  const percentage = getTryOnLoadingPercentage(progress, state);
  if (!visible) return null;
  return (
    <Animated.View testID="tryon-canvas-loading" style={[styles.overlay, frameStyle, { opacity: revealOpacity }]}>
      <View style={styles.dotField} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <LottieView
          ref={player} source={animation} style={styles.animation} resizeMode="cover" autoPlay={false}
          speed={1}
          loop={!staticFrame && segment.loop} progress={staticFrame ? TRY_ON_LOADING_STILL_FRAME : undefined}
          onAnimationLoaded={playSegment}
          onAnimationFinish={handleAnimationFinish}
          onAnimationFailure={handleAnimationFailure}
          testID="tryon-dot-animation"
        />
      </View>
      <View style={styles.status}>
        <TryOnLoadingStatus message={message} activeItem={activeItem} reduceMotion={reduceMotion} visible={visible} />
        <View style={styles.progressRow} accessible accessibilityRole="progressbar" accessibilityLabel="Estimated try-on progress" accessibilityValue={{ min: 0, max: 100, now: percentage }}>
          <View style={styles.progressTrack} onLayout={event => setBarWidth(event.nativeEvent.layout.width)}>
            <Animated.View testID="tryon-progress-fill" style={[styles.progressFill, { transform: [
              { translateX: fill.interpolate({ inputRange: [0, 1], outputRange: [-barWidth / 2, 0] }) },
              { scaleX: fill },
            ] }]} />
          </View>
          <Text style={styles.percentage} testID="tryon-percentage">{percentage}%</Text>
        </View>
      </View>
      <TouchableOpacity style={styles.close} onPress={onMinimize} accessibilityRole="button" accessibilityLabel={minimizeLabel}>
        <X size={18} color="#6B7280" />
      </TouchableOpacity>
    </Animated.View>
  );
}

/** App-side controller. Its clock never comes from the animation asset. */
export function TryOnLoadingExperience({ session, visible, frameStyle, onMinimize, onFinish }: {
  session: TryOnLoadingSession;
  visible: boolean;
  frameStyle?: StyleProp<ViewStyle>;
  onMinimize: () => void;
  onFinish: () => void;
}) {
  const presentation = useTryOnLoadingPresentation(session, visible);
  useEffect(() => {
    if (!visible && session.phase === 'done') onFinish();
  }, [visible, session.phase, onFinish]);
  return <TryOnLoadingOverlay {...presentation} visible={visible} frameStyle={frameStyle} minimizeLabel={session.kind === 'video' ? 'Dismiss video progress' : undefined} onMinimize={onMinimize} onFinish={onFinish} />;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', borderRadius: 28, overflow: 'hidden', backgroundColor: '#FAFAFA', zIndex: 1 },
  close: { position: 'absolute', top: 4, right: 4, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(250,250,250,0.94)', alignItems: 'center', justifyContent: 'center' },
  animation: { width: '100%', height: '100%' },
  status: { paddingTop: 16, paddingBottom: 22, paddingHorizontal: 22 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 },
  percentage: { width: 46, color: '#303C4C', textAlign: 'right', fontSize: 18, lineHeight: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
  progressTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#E5E7E9', overflow: 'hidden' },
  progressFill: { ...StyleSheet.absoluteFillObject, backgroundColor: '#333C47', borderRadius: 2 },
  dotField: { flex: 1, overflow: 'hidden' },
});
