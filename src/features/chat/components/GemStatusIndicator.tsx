import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import type { ExpectedResponseKind } from '../types';
import { statusCopyFor, WeeklyStage } from '../loadingCopy';

interface GemStatusIndicatorProps {
  kind: ExpectedResponseKind;
  stage?: WeeklyStage | null;
  /** When set, shown instead of the computed copy (e.g. the agent's running tool). */
  label?: string | null;
}

const GemStatusIndicator: React.FC<GemStatusIndicatorProps> = ({ kind, stage, label }) => {
  const startedAt = useRef(Date.now());
  const [computedCopy, setCopy] = useState(() => statusCopyFor(kind, 0, stage));
  const copy = label || computedCopy;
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

  if (!copy) {
    // Plain chat: a quiet typing indicator instead of a "thinking" label.
    return (
      <View style={styles.wrapper} accessible accessibilityLabel="Gem is typing">
        {[0, 1, 2].map(index => (
          <Animated.View
            key={index}
            testID="gem-typing-dot"
            style={[
              styles.dot,
              {
                opacity: pulse.interpolate({
                  inputRange: [0.5, 1],
                  outputRange: index === 1 ? [1, 0.4] : [0.4, 1],
                }),
              },
            ]}
          />
        ))}
      </View>
    );
  }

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
  dot: { backgroundColor: '#9CA3AF', borderRadius: 4, height: 8, width: 8 },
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
