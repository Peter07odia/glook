import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

/** Collage-shaped shimmer shown while Gem assembles an outfit. */
const SkeletonOutfitCard: React.FC = () => {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={[styles.card, { opacity: pulse }]}>
      <View style={styles.row}>
        <View style={styles.hero} />
        <View style={styles.grid}>
          {[0, 1, 2, 3].map(index => (
            <View key={index} style={styles.tile} />
          ))}
        </View>
      </View>
      <View style={styles.lineWide} />
      <View style={styles.lineNarrow} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    gap: 10,
    marginHorizontal: 16,
    marginVertical: 6,
    maxWidth: 300,
    padding: 14,
  },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hero: { backgroundColor: '#E5E7EB', borderRadius: 12, height: 128, width: 96 },
  lineNarrow: { backgroundColor: '#E5E7EB', borderRadius: 4, height: 12, width: '40%' },
  lineWide: { backgroundColor: '#E5E7EB', borderRadius: 4, height: 12, width: '75%' },
  row: { flexDirection: 'row', gap: 12 },
  tile: { backgroundColor: '#E5E7EB', borderRadius: 10, height: 56, width: 56 },
});

export default SkeletonOutfitCard;
