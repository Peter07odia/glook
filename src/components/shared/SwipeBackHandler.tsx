import React, { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { PanGestureHandler } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useSwipeBack } from '../../hooks/useSwipeBack';

interface SwipeBackHandlerProps {
  children: ReactNode;
  enabled?: boolean;
  threshold?: number;
  onSwipeStart?: () => void;
  onSwipeComplete?: () => void;
  onSwipeBack: () => void; // REQUIRED custom action
}

export default function SwipeBackHandler({ 
  children, 
  enabled = true, 
  threshold = 100,
  onSwipeStart,
  onSwipeComplete,
  onSwipeBack,
}: SwipeBackHandlerProps) {
  const { gestureHandler, translateX, opacity } = useSwipeBack({
    threshold,
    enabled,
    onSwipeStart,
    onSwipeComplete,
    onSwipeBack,
  });

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX.value }],
      opacity: opacity.value,
    };
  });

  if (!enabled) {
    return <>{children}</>;
  }

  return (
    <PanGestureHandler onGestureEvent={gestureHandler}>
      <Animated.View style={[styles.container, animatedStyle]}>
        {children}
      </Animated.View>
    </PanGestureHandler>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});