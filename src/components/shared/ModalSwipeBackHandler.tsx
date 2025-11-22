import React, { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  runOnJS,
  withSpring,
} from 'react-native-reanimated';

interface ModalSwipeBackHandlerProps {
  children: ReactNode;
  enabled?: boolean;
  threshold?: number;
  onClose: () => void; // Direct close function - NO navigation
  edgeActivationWidth?: number;
}

/**
 * MODAL-ONLY SwipeBackHandler
 * This version ONLY works with modals and NEVER touches navigation
 * Safe for PhotoUpload, TryOnResult, and other modal components
 */
export default function ModalSwipeBackHandler({
  children,
  enabled = true,
  threshold = 100,
  onClose,
  edgeActivationWidth = 30,
}: ModalSwipeBackHandlerProps) {
  const translateX = useSharedValue(0);
  const opacity = useSharedValue(1);

  const handleClose = () => {
    try {
      console.log('🟢 ModalSwipeBack: Closing modal safely');
      onClose();
    } catch (error) {
      console.error('🔴 ModalSwipeBack: Error closing modal:', error);
    }
  };

  const panGesture = Gesture.Pan()
    .enabled(enabled)
    .maxPointers(1)
    .hitSlop({ left: 0, width: edgeActivationWidth })
    .onStart(() => {
      translateX.value = 0;
      opacity.value = 1;
    })
    .onUpdate((event) => {
      if (event.translationX > 0) {
        translateX.value = Math.min(event.translationX, 200);
        opacity.value = Math.max(0.5, 1 - event.translationX / 300);
      }
    })
    .onEnd((event) => {
      if (event.translationX > threshold && event.velocityX > 0) {
        // Complete the swipe back gesture
        translateX.value = withSpring(200, { damping: 20, stiffness: 100 });
        opacity.value = withSpring(0, { damping: 20, stiffness: 100 });
        runOnJS(handleClose)();
      } else {
        // Reset the gesture
        translateX.value = withSpring(0, { damping: 20, stiffness: 100 });
        opacity.value = withSpring(1, { damping: 20, stiffness: 100 });
      }
    })
    .onFinalize(() => {
      translateX.value = 0;
      opacity.value = 1;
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
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.container, animatedStyle]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
