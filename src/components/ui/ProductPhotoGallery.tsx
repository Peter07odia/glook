import React, { useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { ImageOff, RotateCcw } from 'lucide-react-native';
import ZoomableImage from './ZoomableImage';
import { colors } from '../../constants/colors';

interface Props {
  images: string[];
  title: string;
  width: number;
  height: number;
  index: number;
  onIndexChange: (index: number) => void;
  onExpand?: () => void;
  expanded?: boolean;
  hideCounter?: boolean;
}

function Photo({ uri, title, width, height, onExpand, expanded, onZoomChange }: {
  uri: string; title: string; width: number; height: number; onExpand?: () => void;
  expanded?: boolean; onZoomChange: (zoomed: boolean) => void;
}) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (failed) return (
    <View style={[styles.unavailable, { width, height }]}>
      <ImageOff size={24} color={colors.text.secondary} />
      <Text style={styles.message}>Photo couldn’t load</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry product photo"
        style={styles.retry} onPress={() => { setFailed(false); setAttempt(value => value + 1); }}>
        <RotateCcw size={14} color={colors.text.primary} /><Text style={styles.message}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
  return expanded ? (
    <ZoomableImage key={`${uri}-${attempt}`} uri={uri} width={width} height={height}
      resizeMode="contain" resetKey={uri} onZoomChange={onZoomChange} onError={() => setFailed(true)} />
  ) : (
    <TouchableOpacity activeOpacity={0.98} accessibilityRole="button"
      accessibilityLabel={`View full photo of ${title}`} accessibilityHint="Opens a zoomable photo. Swipe left or right to browse photos."
      onPress={onExpand} style={{ width, height }}>
      <Image key={`${uri}-${attempt}`} source={{ uri }} style={{ width, height }}
        contentFit="contain" cachePolicy="memory-disk" transition={100} onError={() => setFailed(true)} />
    </TouchableOpacity>
  );
}

export default function ProductPhotoGallery({ images, title, width, height, index, onIndexChange, onExpand, expanded, hideCounter }: Props) {
  const list = useRef<FlatList<string>>(null);
  const [zoomed, setZoomed] = useState(false);
  const selected = Math.min(index, Math.max(0, images.length - 1));
  useEffect(() => {
    if (images.length) list.current?.scrollToOffset({ offset: selected * width, animated: false });
  }, [selected, width, images.length]);

  if (!images.length) return <View style={[styles.unavailable, { width, height }]}>
    <ImageOff size={24} color={colors.text.secondary} /><Text style={styles.message}>Photo unavailable</Text>
  </View>;

  return <View style={[styles.container, { width, height }]}>
    <FlatList ref={list} data={images} horizontal pagingEnabled bounces={false}
      testID={expanded ? 'expanded-product-gallery' : 'product-gallery'}
      showsHorizontalScrollIndicator={false} scrollEnabled={!zoomed && images.length > 1}
      initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3}
      keyExtractor={uri => uri} extraData={width}
      getItemLayout={(_, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
      onMomentumScrollEnd={event => onIndexChange(Math.min(images.length - 1, Math.max(0,
        Math.round(event.nativeEvent.contentOffset.x / width))))}
      renderItem={({ item }) => <Photo uri={item} title={title} width={width} height={height}
        onExpand={onExpand} expanded={expanded} onZoomChange={setZoomed} />}
    />
    {images.length > 1 && !hideCounter ? <View style={styles.counter} accessible accessibilityRole="adjustable"
      accessibilityLabel="Product photos" accessibilityValue={{ min: 1, max: images.length, now: selected + 1, text: `${selected + 1} of ${images.length}` }}
      accessibilityActions={[{ name: 'increment', label: 'Next photo' }, { name: 'decrement', label: 'Previous photo' }]}
      onAccessibilityAction={event => onIndexChange(event.nativeEvent.actionName === 'increment'
        ? Math.min(images.length - 1, selected + 1) : Math.max(0, selected - 1))}>
      <Text style={styles.counterText}>{selected + 1} / {images.length}</Text>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#F5F5F5' },
  unavailable: { backgroundColor: '#F5F5F5', alignItems: 'center', justifyContent: 'center', gap: 10 },
  message: { fontFamily: 'System', fontSize: 13, lineHeight: 19, color: colors.text.secondary },
  retry: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, paddingHorizontal: 16 },
  counter: { position: 'absolute', right: 16, bottom: 16, minHeight: 32, minWidth: 48,
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' },
  counterText: { fontFamily: 'System', fontSize: 12, lineHeight: 18, color: colors.text.primary, fontWeight: '500' },
});
