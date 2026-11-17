import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Shirt } from 'lucide-react-native';
import Animated, {
  Easing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';
import type { TryOnLoadingItem } from './tryOnLoadingModel';
import { frostedLoaderLayout } from './frostedLoaderGeometry';
import { frostedLoaderNative } from './frostedLoaderNative';

const PercentageInput = Animated.createAnimatedComponent(TextInput);
function ItemPhoto({ item, done }: { item?: TryOnLoadingItem; done: boolean }) {
  const [failed, setFailed] = useState(false);
  if (done) return <Check size={20} color="#111111" strokeWidth={2.3} />;
  return item?.imageUrl && !failed
    ? <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="contain" onError={() => setFailed(true)} />
    : <Shirt size={20} color="#6B7280" />;
}

type Content = { message: string; item?: TryOnLoadingItem; done: boolean };
/** The row stays put. Only messages slide; thumbnails have their own scale/fade transition. */
export const TryOnLoadingStatus = memo(function TryOnLoadingStatus({
  message, activeItem, reduceMotion, visible, width = 360, progress = 0, done = false,
}: {
  message: string; activeItem?: TryOnLoadingItem; reduceMotion: boolean; visible: boolean;
  width?: number; progress?: number; done?: boolean;
}) {
  const layout = frostedLoaderLayout(width, 1);
  const content = useMemo<Content>(() => ({ message, item: activeItem, done }), [message, activeItem, done]);
  const [incoming, setIncoming] = useState(content);
  const [outgoing, setOutgoing] = useState<Content | null>(null);
  const [tileChanged, setTileChanged] = useState(false);
  const shown = useRef(content);
  const enter = useSharedValue(1), exit = useSharedValue(1);
  const tileIn = useSharedValue(1), tileOut = useSharedValue(1);
  const percentage = useSharedValue(0);
  const target = done ? 100 : Math.min(99, Math.floor(Math.max(0, Number.isFinite(progress) ? progress : 0) * 100));

  useEffect(() => {
    percentage.value = withTiming(Math.max(percentage.value, target), { duration: reduceMotion ? 0 : 420 });
  }, [target, reduceMotion, percentage]);

  useEffect(() => {
    if (!visible || (shown.current.message === content.message && shown.current.item?.imageUrl === content.item?.imageUrl && shown.current.done === content.done)) {
      setIncoming(content); setOutgoing(null); shown.current = content;
      enter.value = 1; exit.value = 1; tileIn.value = 1; tileOut.value = 1;
      return;
    }
    const changed = shown.current.item?.imageUrl !== content.item?.imageUrl || shown.current.done !== content.done;
    setOutgoing(shown.current); setIncoming(content); setTileChanged(changed); shown.current = content;
    enter.value = 0; exit.value = 0; tileIn.value = changed ? .8 : 1; tileOut.value = 0;
    if (!visible || reduceMotion) {
      // A cross-fade avoids lateral motion and scale overshoot with Reduce Motion.
      enter.value = withTiming(1, { duration: 160 });
      exit.value = withTiming(1, { duration: 160 });
      tileIn.value = 1; tileOut.value = withTiming(1, { duration: 160 });
    } else {
      exit.value = withTiming(1, { duration: 300, easing: Easing.in(Easing.cubic) });
      enter.value = withDelay(180, withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }));
      tileOut.value = withTiming(1, { duration: 200 });
      tileIn.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.back(1.6)) });
    }
    const timer = setTimeout(() => setOutgoing(null), reduceMotion ? 180 : 680);
    return () => { clearTimeout(timer); [enter, exit, tileIn, tileOut].forEach(cancelAnimation); };
  }, [content, visible, reduceMotion, enter, exit, tileIn, tileOut]);
  useEffect(() => () => cancelAnimation(percentage), [percentage]);

  const newTileStyle = useAnimatedStyle(() => ({ opacity: reduceMotion ? enter.value : Math.min(1, Math.max(0, (tileIn.value - .8) / .2)), transform: [{ scale: reduceMotion ? 1 : tileIn.value }] }));
  const oldTileStyle = useAnimatedStyle(() => ({ opacity: 1 - tileOut.value, transform: [{ scale: reduceMotion ? 1 : 1 - .15 * tileOut.value }] }));
  const incomingStyle = useAnimatedStyle(() => ({ opacity: enter.value, transform: [{ translateX: reduceMotion ? 0 : (1 - enter.value) * layout.travel }] }));
  const outgoingStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.value, transform: [{ translateX: reduceMotion ? 0 : -exit.value * layout.travel }] }));
  const percentageProps = useAnimatedProps(() => ({ text: String(Math.floor(percentage.value)), defaultValue: String(Math.floor(percentage.value)) }));
  const messageWidth = Math.max(1, width - layout.padding * 2 - layout.tile - layout.percentWidth - layout.gap * 2);
  const Message = frostedLoaderNative?.SkiaLoadingMessage;
  const tileStyle = { width: layout.tile, height: layout.tile, borderRadius: layout.tileRadius };

  return <View style={[styles.row, { paddingHorizontal: layout.padding, gap: layout.gap, height: layout.tile }]}
    accessible accessibilityRole="progressbar" accessibilityLabel={message}
    accessibilityValue={{ min: 0, max: 100, now: target }}>
    <View style={tileStyle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.photo, tileStyle, tileChanged && newTileStyle]}>
        <ItemPhoto key={`${incoming.item?.imageUrl}-${incoming.done}`} item={incoming.item} done={incoming.done} />
      </Animated.View>
      {outgoing && tileChanged && <Animated.View style={[styles.photo, styles.overlap, tileStyle, oldTileStyle]}>
        <ItemPhoto item={outgoing.item} done={outgoing.done} />
      </Animated.View>}
    </View>
    <View style={[styles.viewport, { width: messageWidth, height: layout.tile }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Message && !reduceMotion ? <Message incoming={incoming.message} outgoing={outgoing?.message} enter={enter} exit={exit}
        width={messageWidth} height={layout.tile} size={layout.textSize} travel={layout.travel} /> : <>
        {outgoing && <Animated.Text numberOfLines={1} style={[styles.message, styles.overlap, { fontSize: layout.textSize, lineHeight: layout.tile }, outgoingStyle]}>{outgoing.message}</Animated.Text>}
        <Animated.Text numberOfLines={1} style={[styles.message, { fontSize: layout.textSize, lineHeight: layout.tile }, incomingStyle]}>{incoming.message}</Animated.Text>
      </>}
    </View>
    <View style={[styles.percent, { width: layout.percentWidth }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <PercentageInput testID="tryon-percentage-number" editable={false} caretHidden contextMenuHidden pointerEvents="none"
        underlineColorAndroid="transparent" defaultValue={String(target)} animatedProps={percentageProps}
        style={[styles.number, { width: layout.percentWidth - layout.percentSize, fontSize: layout.numberSize, height: layout.tile }]} />
      <Text style={[styles.percentSign, { fontSize: layout.percentSize }]}>%</Text>
    </View>
  </View>;
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', width: '100%' },
  photo: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: .1, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  image: { width: '78%', height: '78%' },
  viewport: { overflow: 'hidden', justifyContent: 'center' },
  overlap: { position: 'absolute', left: 0, top: 0 },
  message: { color: '#1A1A1A', fontWeight: '500', width: '100%' },
  percent: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end' },
  number: { color: '#111111', textAlign: 'right', fontWeight: '600', fontVariant: ['tabular-nums'], padding: 0, margin: 0, includeFontPadding: false },
  percentSign: { color: '#111111', fontWeight: '600', marginLeft: 1 },
});
