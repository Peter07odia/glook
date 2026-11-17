import React, { useEffect, useMemo, useState } from 'react';
import { PixelRatio, Platform, StyleSheet } from 'react-native';
import {
  Blur, BlurMask, Canvas, ColorMatrix, Fill, Group, Image as SkImageView,
  LinearGradient, Mask, Paint, Path, Rect, Text, Turbulence,
  drawAsImage, matchFont, useImage, vec,
  type SkImage,
} from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { frostedBlobRadius, frostedLensFrame, frostedLoaderLayout } from './frostedLoaderGeometry';
import { Skia } from '@shopify/react-native-skia';

const SATURATION = [
  0.80315, 0.1788, 0.01805, 0, 0,
  0.05315, 0.9288, 0.01805, 0, 0,
  0.05315, 0.1788, 0.76805, 0, 0,
  0, 0, 0, 1, 0,
];
const GRAYSCALE = [
  .2126, .7152, .0722, 0, 0, .2126, .7152, .0722, 0, 0,
  .2126, .7152, .0722, 0, 0, 0, 0, 0, 1, 0,
];
type Layers = { source: SkImage; frost: SkImage; lens: SkImage; width: number; height: number };

/** Filter only on image/size changes. The waiting loop samples these cached textures. */
function useCachedLayers(image: SkImage | null, width: number, height: number, onError: () => void) {
  const [layers, setLayers] = useState<Layers | null>(null);
  useEffect(() => {
    let active = true;
    setLayers(null);
    if (!image || width <= 0 || height <= 0) return;
    const { blur, lensBlur } = frostedLoaderLayout(width, height);
    const density = Math.min(2, PixelRatio.get());
    const size = { width: Math.ceil(width * density), height: Math.ceil(height * density) };
    const imageView = (sigma: number, frost: boolean) => (
      <Group transform={[{ scale: density }]}>
        <Fill color="white" />
        <SkImageView image={image} x={0} y={0} width={width} height={height} fit="contain">
          <Blur blur={sigma} mode="clamp" />
          {frost && <ColorMatrix matrix={SATURATION} />}
        </SkImageView>
        <Fill color="white" opacity={frost ? .3 : .06} />
        {frost && <Group layer={<Paint><ColorMatrix matrix={GRAYSCALE} /></Paint>}>
          <Rect x={0} y={0} width={width} height={height} opacity={.06} blendMode="overlay">
            <Turbulence freqX={.8} freqY={.8} octaves={1} seed={7} />
          </Rect>
        </Group>}
      </Group>
    );
    void Promise.all([
      drawAsImage(imageView(blur, true), size),
      drawAsImage(imageView(lensBlur, false), size),
    ]).then(([frost, lens]) => {
      if (active) setLayers({ source: image, frost, lens, width, height });
      else { frost.dispose(); lens.dispose(); }
    }).catch(() => { if (active) onError(); });
    // Displayed textures are released by Skia when the last render reference is gone.
    return () => { active = false; };
  }, [image, width, height, onError]);
  return layers?.source === image && layers.width === width && layers.height === height ? layers : null;
}

export interface SkiaTryOnLoadingSurfaceProps {
  source: string | null;
  resultSource: string | null;
  width: number;
  height: number;
  visible: boolean;
  still: boolean;
  paused: boolean;
  intro: SharedValue<number>;
  mix: SharedValue<number>;
  reveal: SharedValue<number>;
  rowOpacity: SharedValue<number>;
  onReady: (key: string | null) => void;
  onError: () => void;
}

export function SkiaTryOnLoadingSurface({ source, resultSource, width, height, visible, still, paused, intro, mix, reveal, rowOpacity, onReady, onError }: SkiaTryOnLoadingSurfaceProps) {
  const baseImage = useImage(source, onError);
  const resultImage = useImage(resultSource, onError);
  const base = useCachedLayers(baseImage, width, height, onError);
  const result = useCachedLayers(resultImage, width, height, onError);
  const time = useSharedValue(0);
  const frame = useFrameCallback(({ timeSincePreviousFrame }) => {
    time.value += Math.min(64, timeSincePreviousFrame ?? 0) / 1000;
  }, false);
  useEffect(() => { frame.setActive(visible && !still && !paused); return () => frame.setActive(false); }, [frame, visible, still, paused]);
  useEffect(() => { onReady(base && (!resultSource || result) ? (resultSource || source) : null); }, [base, result, resultSource, source, onReady]);
  const layout = frostedLoaderLayout(width, height);
  const center = useDerivedValue(() => frostedLensFrame(width, height, still ? 0 : time.value, intro.value, reveal.value, still));
  const pointCount = Platform.OS === 'android' ? 48 : 90;
  const blob = useDerivedValue(() => {
    const path = Skia.Path.Make();
    const count = pointCount;
    const t = still ? 0 : time.value;
    const { cx, cy, radius } = center.value;
    for (let i = 0; i <= count; i++) {
      const angle = i / count * Math.PI * 2;
      const r = frostedBlobRadius(angle, radius, t);
      const x = cx + Math.cos(angle) * r, y = cy + Math.sin(angle) * r * 1.06;
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    }
    return path.close();
  });
  const lensOrigin = useDerivedValue(() => vec(center.value.cx, center.value.cy));
  const lensTransform = useDerivedValue(() => [{ scale: 1 + .05 * (1 - reveal.value) }]);
  const frostOpacity = useDerivedValue(() => intro.value * (1 - reveal.value));
  const lensOpacity = useDerivedValue(() => 1 - reveal.value);
  const washColors = useDerivedValue(() => ['rgba(255,255,255,0)', `rgba(255,255,255,${.75 * rowOpacity.value})`]);
  if (!base) return null;
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden>
      <Fill color="white" />
      <SkImageView image={base.source} x={0} y={0} width={width} height={height} fit="contain" />
      {result && <Group opacity={mix}><SkImageView image={result.source} x={0} y={0} width={width} height={height} fit="contain" /></Group>}
      <Group opacity={frostOpacity}>
        <SkImageView image={base.frost} x={0} y={0} width={width} height={height} fit="fill" />
        {result && <SkImageView opacity={mix} image={result.frost} x={0} y={0} width={width} height={height} fit="fill" />}
      </Group>
      <Group opacity={lensOpacity}>
        <Mask mask={<Path path={blob} color="white"><BlurMask blur={layout.feather} style="normal" /></Path>}>
          <Group origin={lensOrigin} transform={lensTransform}>
            <SkImageView image={base.lens} x={0} y={0} width={width} height={height} fit="fill" />
            {result && <SkImageView opacity={mix} image={result.lens} x={0} y={0} width={width} height={height} fit="fill" />}
          </Group>
        </Mask>
      </Group>
      <Rect x={0} y={height - layout.washHeight} width={width} height={layout.washHeight}>
        <LinearGradient start={vec(0, height - layout.washHeight)} end={vec(0, height)} colors={washColors} />
      </Rect>
    </Canvas>
  );
}

export function SkiaLoadingMessage({ incoming, outgoing, enter, exit, width, height, size, travel }: {
  incoming: string; outgoing?: string; enter: SharedValue<number>; exit: SharedValue<number>;
  width: number; height: number; size: number; travel: number;
}) {
  const font = useMemo(() => matchFont({ fontFamily: Platform.OS === 'ios' ? 'Helvetica Neue' : 'sans-serif', fontSize: size, fontWeight: '500' }), [size]);
  const xIn = useDerivedValue(() => (1 - enter.value) * travel);
  const xOut = useDerivedValue(() => -exit.value * travel);
  const opacityOut = useDerivedValue(() => 1 - exit.value);
  const blurIn = useDerivedValue(() => (1 - enter.value) * 1.5);
  const blurOut = useDerivedValue(() => exit.value * 1.5);
  return <Canvas style={{ width, height }} pointerEvents="none" accessibilityElementsHidden>
    <Group clip={{ x: 0, y: 0, width, height }}>
      {outgoing && <Group opacity={opacityOut} layer={<Paint><Blur blur={blurOut} /></Paint>}>
        <Text text={outgoing} x={xOut} y={height / 2 + size * .35} font={font} color="#1A1A1A" />
      </Group>}
      <Group opacity={enter} layer={<Paint><Blur blur={blurIn} /></Paint>}>
        <Text text={incoming} x={xIn} y={height / 2 + size * .35} font={font} color="#1A1A1A" />
      </Group>
    </Group>
  </Canvas>;
}
