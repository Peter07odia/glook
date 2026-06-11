import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

interface SkeletonResultCardProps {
  width: number;
  height: number;
}

/**
 * Pulsing placeholder matching VisualResultCard dimensions, shown in the
 * chat results grid while a product search is in flight.
 */
const SkeletonResultCard: React.FC<SkeletonResultCardProps> = ({ width, height }) => {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: true })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={[styles.card, { width, height, opacity: pulse }]}>
      <View style={styles.image} />
      <View style={styles.body}>
        <View style={styles.lineWide} />
        <View style={styles.lineNarrow} />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  body: {
    gap: 8,
    padding: 12
  },
  card: {
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    overflow: 'hidden'
  },
  image: {
    backgroundColor: '#E5E7EB',
    flex: 1
  },
  lineNarrow: {
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    height: 12,
    width: '45%'
  },
  lineWide: {
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    height: 12,
    width: '80%'
  }
});

export default SkeletonResultCard;
