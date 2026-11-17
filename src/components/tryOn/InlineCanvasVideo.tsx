import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { ResizeMode, Video } from 'expo-av';
import { Play } from 'lucide-react-native';
import { CANVAS_VIDEO_RESIZE_MODE } from './canvasVideoPresentation';

interface InlineCanvasVideoProps {
  uri: string;
  onError: (error: string) => void;
  onReady?: (uri: string) => void;
  // When set (e.g. a side panel is open), a tap calls this instead of pausing.
  onTapOverride?: () => void;
  tapOverrideLabel?: string;
}

const PLAY_ICON_FADE_MS = 180;

export function InlineCanvasVideo({
  uri,
  onError,
  onReady,
  onTapOverride,
  tapOverrideLabel = 'Close panel',
}: InlineCanvasVideoProps) {
  const [isPaused, setIsPaused] = useState(false);
  const playIconOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setIsPaused(false);
  }, [uri]);

  useEffect(() => {
    const animation = Animated.timing(playIconOpacity, {
      toValue: isPaused ? 1 : 0,
      duration: PLAY_ICON_FADE_MS,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [isPaused, playIconOpacity]);

  return (
    <View style={styles.frame}>
      <Video
        testID="inline-canvas-video-surface"
        source={{ uri }}
        style={styles.video}
        resizeMode={CANVAS_VIDEO_RESIZE_MODE as ResizeMode}
        useNativeControls={false}
        shouldPlay={!isPaused}
        isLooping
        isMuted
        onError={onError}
        onReadyForDisplay={() => onReady?.(uri)}
      />

      <Pressable
        accessibilityLabel={onTapOverride ? tapOverrideLabel : isPaused ? 'Play video' : 'Pause video'}
        accessibilityRole="button"
        style={styles.videoTapTarget}
        onPress={() => {
          if (onTapOverride) {
            onTapOverride();
            return;
          }
          setIsPaused(current => !current);
        }}
      />

      <Animated.View
        pointerEvents="none"
        style={[styles.playIcon, { opacity: playIconOpacity }]}
      >
        <Play size={30} color="#FFFFFF" fill="#FFFFFF" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '90%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  videoTapTarget: {
    ...StyleSheet.absoluteFillObject,
  },
  playIcon: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(9, 16, 31, 0.6)',
  },
});
