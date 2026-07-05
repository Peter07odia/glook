import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import type { ExpectedResponseKind } from '../types';
import { statusCopyFor, WeeklyStage } from '../loadingCopy';

interface GemStatusIndicatorProps {
  kind: ExpectedResponseKind;
  stage?: WeeklyStage | null;
}

const GemStatusIndicator: React.FC<GemStatusIndicatorProps> = ({ kind, stage }) => {
  const startedAt = useRef(Date.now());
  const [copy, setCopy] = useState(() => statusCopyFor(kind, 0, stage));
  const pulse = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    setCopy(statusCopyFor(kind, Date.now() - startedAt.current, stage));
    const interval = setInterval(() => {
      setCopy(statusCopyFor(kind, Date.now() - startedAt.current, stage));
    }, 1000);
    return () => clearInterval(interval);
  }, [kind, stage]);

  return (
    <View style={styles.wrapper}>
      <Animated.View style={{ opacity: pulse }}>
        <Sparkles size={14} color={colors.primary ?? '#7C3AED'} />
      </Animated.View>
      <Text style={styles.text}>{copy}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  text: { color: '#6B7280', fontSize: 13, fontWeight: '600' },
  wrapper: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#F3F4F6',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});

export default GemStatusIndicator;
