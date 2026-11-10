import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { Shirt } from 'lucide-react-native';
import type { TryOnLoadingItem } from './tryOnLoadingModel';

function ItemPhoto({ item }: { item: TryOnLoadingItem }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.imageUrl]);
  return (
    <View style={styles.photo} accessible accessibilityLabel={item.name} testID="tryon-active-item">
      {typeof item.imageUrl === 'string' && item.imageUrl && !failed
        ? <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="contain" onError={() => setFailed(true)} />
        : <Shirt size={22} color="#6B7280" />}
    </View>
  );
}

/** The photo and its phrase move as one unit, so an old photo never gains a new caption. */
export const TryOnLoadingStatus = memo(function TryOnLoadingStatus({ message, activeItem, reduceMotion, visible }: {
  message: string;
  activeItem?: TryOnLoadingItem;
  reduceMotion: boolean;
  visible: boolean;
}) {
  const content = useMemo(() => ({ message, item: activeItem }), [message, activeItem]);
  const [displayed, setDisplayed] = useState(content);
  const shown = useRef(content);
  const translate = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible || reduceMotion) {
      shown.current = content;
      setDisplayed(content);
      translate.setValue(0);
      opacity.setValue(1);
      return;
    }
    if (shown.current === content) return;
    let active = true;
    const outgoing = Animated.parallel([
      Animated.timing(translate, { toValue: -18, duration: 150, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }),
    ]);
    let incoming: Animated.CompositeAnimation | undefined;
    outgoing.start(({ finished }) => {
      if (!active || !finished) return;
      shown.current = content;
      setDisplayed(content);
      translate.setValue(22);
      incoming = Animated.parallel([
        Animated.timing(translate, { toValue: 0, duration: 240, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 240, useNativeDriver: true }),
      ]);
      incoming.start();
    });
    return () => { active = false; outgoing.stop(); incoming?.stop(); };
  }, [content, visible, reduceMotion, translate, opacity]);

  return (
    <View style={styles.viewport}>
      <Animated.View style={[styles.row, { opacity, transform: [{ translateX: translate }] }]}>
        {displayed.item && <ItemPhoto key={displayed.item.imageUrl} item={displayed.item} />}
        <View style={styles.copy} accessibilityLiveRegion="polite">
          <Text style={[styles.message, !displayed.item && styles.centered]} numberOfLines={2}>{displayed.message}</Text>
        </View>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  viewport: { overflow: 'hidden', minHeight: 64, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 },
  photo: { width: 48, height: 60, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#ECEDEE', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  copy: { flex: 1 },
  message: { color: '#30343A', fontSize: 15, lineHeight: 22, fontWeight: '500' },
  centered: { textAlign: 'center' },
});
