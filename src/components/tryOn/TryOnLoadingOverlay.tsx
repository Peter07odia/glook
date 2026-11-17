import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image, StyleSheet, TouchableOpacity, View,
  type ImageSourcePropType, type StyleProp, type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { X } from 'lucide-react-native';
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { type TryOnLoadingPresentation, type TryOnLoadingSession } from './tryOnLoadingModel';
import { useTryOnLoadingPresentation } from './useTryOnLoadingPresentation';
import { TryOnLoadingStatus } from './TryOnLoadingStatus';
import { FROSTED_LOADER_FINISH_MS, frostedLoaderLayout } from './frostedLoaderGeometry';
import { frostedLoaderNative } from './frostedLoaderNative';

export interface TryOnLoadingOverlayProps extends TryOnLoadingPresentation {
  visible: boolean;
  source?: ImageSourcePropType | null;
  resultSource?: ImageSourcePropType | null;
  isVideo?: boolean;
  frameStyle?: StyleProp<ViewStyle>;
  reduceMotion: boolean;
  onMinimize: () => void;
  onFinish: () => void;
  minimizeLabel?: string;
}

function sourceUri(source?: ImageSourcePropType | null) {
  if (!source) return null;
  const resolved = Image.resolveAssetSource(source);
  return resolved?.uri ?? null;
}

/** Owns only presentation; service completion and session identity remain app-controlled. */
export function TryOnLoadingOverlay({
  visible, source, resultSource, isVideo = false, progress, state, message, activeItem,
  frameStyle, reduceMotion, onMinimize, onFinish, minimizeLabel = 'Minimize try-on progress',
}: TryOnLoadingOverlayProps) {
  const initialSource = useRef(source);
  if (!initialSource.current && source) initialSource.current = source;
  const baseUri = sourceUri(initialSource.current);
  const nextUri = isVideo ? null : sourceUri(resultSource);
  const resultUri = nextUri === baseUri ? null : nextUri;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [preparedKey, setPreparedKey] = useState<string | null>(null);
  const [materialFailed, setMaterialFailed] = useState(false);
  const intro = useSharedValue(reduceMotion ? 1 : 0), mix = useSharedValue(0), reveal = useSharedValue(0);
  const rowOpacity = useSharedValue(0), overlayOpacity = useSharedValue(1);
  const finished = useRef(false), finishCallback = useRef(onFinish);
  finishCallback.current = onFinish;
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true; finishCallback.current();
  }, []);
  const failMaterial = useCallback(() => setMaterialFailed(true), []);
  const Surface = materialFailed ? null : frostedLoaderNative?.SkiaTryOnLoadingSurface;
  const canReveal = !Surface || !baseUri || preparedKey === (resultUri || baseUri);
  const ready = state === 'done' && canReveal;
  const layout = frostedLoaderLayout(size.width || 360, size.height);

  useEffect(() => {
    if (!visible) return;
    intro.value = withTiming(1, { duration: reduceMotion ? 0 : 800, easing: Easing.out(Easing.cubic) });
    rowOpacity.value = withTiming(1, { duration: reduceMotion ? 0 : 800, easing: Easing.out(Easing.cubic) });
    return () => { cancelAnimation(intro); cancelAnimation(rowOpacity); };
  }, [visible, reduceMotion, intro, rowOpacity]);

  useEffect(() => {
    if (!visible || !ready) return;
    const duration = reduceMotion || !Surface ? 180 : FROSTED_LOADER_FINISH_MS;
    if (reduceMotion || !Surface) {
      overlayOpacity.value = withTiming(0, { duration }, complete => { if (complete) runOnJS(finish)(); });
    } else {
      mix.value = withTiming(1, { duration: 500, easing: Easing.inOut(Easing.cubic) });
      reveal.value = withDelay(500, withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.cubic) }));
      rowOpacity.value = withDelay(2100, withTiming(0, { duration: 500 }));
      // This also reveals the already-ready native video beneath the frozen still.
      overlayOpacity.value = withDelay(isVideo ? 500 : 2100, withTiming(0, { duration: isVideo ? 1800 : 500 }, complete => {
        if (complete) runOnJS(finish)();
      }));
    }
    // A paused frame clock or missing native callback cannot trap a ready result.
    const timer = setTimeout(finish, duration + 200);
    return () => { clearTimeout(timer); [mix, reveal, rowOpacity, overlayOpacity].forEach(cancelAnimation); };
  }, [visible, ready, reduceMotion, Surface, isVideo, mix, reveal, rowOpacity, overlayOpacity, finish]);

  useEffect(() => {
    if (!visible || state !== 'done' || canReveal) return;
    const timer = setTimeout(failMaterial, 5000);
    return () => clearTimeout(timer);
  }, [visible, state, canReveal, failMaterial]);
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlayOpacity.value }));
  const rowStyle = useAnimatedStyle(() => ({ opacity: rowOpacity.value }));
  const finishingMessage = isVideo ? 'Your video is ready' : 'Your look is ready';
  const visibleMessage = state === 'done' && !ready ? (isVideo ? 'Loading your video…' : 'Almost ready…') : ready ? finishingMessage : message;
  if (!visible) return null;
  return (
    <Animated.View testID="tryon-canvas-loading" style={[styles.overlay, frameStyle, overlayStyle]}
      onLayout={({ nativeEvent: { layout } }) => setSize(previous => previous.width === layout.width && previous.height === layout.height ? previous : { width: layout.width, height: layout.height })}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {initialSource.current && <Image source={initialSource.current} style={StyleSheet.absoluteFill} resizeMode="contain" blurRadius={Surface ? 0 : layout.blur} />}
        {!Surface && <View style={[StyleSheet.absoluteFill, styles.fallbackTint]} />}
        {Surface && size.width > 0 && size.height > 0 && <Surface
          source={baseUri} resultSource={resultUri} width={size.width} height={size.height}
          visible={visible} still={reduceMotion} paused={state === 'background' || state === 'failed' || ready}
          intro={intro} mix={mix} reveal={reveal} rowOpacity={rowOpacity}
          onReady={setPreparedKey} onError={failMaterial} />}
        {!Surface && <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,.75)']}
          style={[styles.fallbackWash, { height: layout.washHeight }]} />}
      </View>
      <Animated.View style={[styles.status, { bottom: layout.rowBottom }, rowStyle]}>
        <TryOnLoadingStatus message={visibleMessage} activeItem={activeItem} reduceMotion={reduceMotion}
          visible={visible} width={size.width || 360} progress={ready ? 1 : Math.min(.99, progress)} done={ready} />
      </Animated.View>
      <TouchableOpacity style={styles.close} onPress={onMinimize} accessibilityRole="button" accessibilityLabel={minimizeLabel}>
        <X size={16} color="#555555" />
      </TouchableOpacity>
    </Animated.View>
  );
}

export function TryOnLoadingExperience({ session, visible, source, resultSource, frameStyle, onMinimize, onFinish }: {
  session: TryOnLoadingSession; visible: boolean; source?: ImageSourcePropType | null; resultSource?: ImageSourcePropType | null;
  frameStyle?: StyleProp<ViewStyle>; onMinimize: () => void; onFinish: () => void;
}) {
  const { appActive, ...presentation } = useTryOnLoadingPresentation(session, visible);
  const shown = visible && appActive;
  useEffect(() => { if (!shown && session.phase === 'done') onFinish(); }, [shown, session.phase, onFinish]);
  return <TryOnLoadingOverlay {...presentation} source={source} resultSource={resultSource} isVideo={session.kind === 'video'}
    visible={shown} frameStyle={frameStyle} minimizeLabel={session.kind === 'video' ? 'Dismiss video progress' : undefined}
    onMinimize={onMinimize} onFinish={onFinish} />;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', borderRadius: 24, overflow: 'hidden', backgroundColor: '#FFFFFF', zIndex: 1 },
  close: { position: 'absolute', top: 4, right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  status: { position: 'absolute', left: 0, right: 0 },
  fallbackTint: { backgroundColor: 'rgba(255,255,255,.3)' },
  fallbackWash: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
