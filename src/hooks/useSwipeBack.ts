import { useCallback } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import { 
  useSharedValue, 
  runOnJS, 
  withSpring 
} from 'react-native-reanimated';

interface UseSwipeBackOptions {
  threshold?: number;
  enabled?: boolean;
  onSwipeStart?: () => void;
  onSwipeComplete?: () => void;
  onSwipeBack: () => void; // REQUIRED custom action - no more navigation.goBack()
}

export function useSwipeBack({
  threshold = 100,
  enabled = true,
  onSwipeStart,
  onSwipeComplete,
  onSwipeBack,
}: UseSwipeBackOptions) {
  const translateX = useSharedValue(0);
  const opacity = useSharedValue(1);

  const handleSwipeBack = useCallback(() => {
    try {
      console.log('🔄 SwipeBack: Executing custom swipe back action');
      onSwipeBack();
      onSwipeComplete?.();
    } catch (error) {
      console.error('❌ SwipeBack: Error in swipe back action:', error);
      onSwipeComplete?.();
    }
  }, [onSwipeBack, onSwipeComplete]);

  const panGesture = Gesture.Pan()
    .onStart(() => {
      if (enabled) {
        translateX.value = 0;
        runOnJS(onSwipeStart || (() => {}))();
      }
    })
    .onUpdate((event) => {
      if (enabled && event.translationX > 0) {
        translateX.value = Math.min(event.translationX, 200);
        opacity.value = Math.max(0.5, 1 - event.translationX / 300);
      }
    })
    .onEnd((event) => {
      if (!enabled) return;
      
      if (event.translationX > threshold && event.velocityX > 0) {
        // Complete the swipe back gesture
        translateX.value = withSpring(200, { damping: 20, stiffness: 100 });
        opacity.value = withSpring(0, { damping: 20, stiffness: 100 });
        runOnJS(handleSwipeBack)();
      } else {
        // Reset the gesture
        translateX.value = withSpring(0, { damping: 20, stiffness: 100 });
        opacity.value = withSpring(1, { damping: 20, stiffness: 100 });
      }
    });

  return {
    gestureHandler: panGesture,
    translateX,
    opacity,
  };
}