import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import {
  ResizeMode,
  Video,
  type AVPlaybackStatus,
  type AVPlaybackStatusSuccess,
} from 'expo-av';
import {
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react-native';
import {
  CANVAS_VIDEO_CONTENT_SCALE,
  CANVAS_VIDEO_RESIZE_MODE,
} from './canvasVideoPresentation';

interface InlineCanvasVideoProps {
  uri: string;
  onError: (error: string) => void;
}

export const formatPlaybackTime = (millis?: number): string => {
  const totalSeconds = Math.max(0, Math.floor((millis ?? 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
};

export const getRelativeSeekPosition = (
  positionMillis: number,
  deltaMillis: number,
  durationMillis: number,
): number => Math.min(durationMillis, Math.max(0, positionMillis + deltaMillis));

export function InlineCanvasVideo({ uri, onError }: InlineCanvasVideoProps) {
  const videoRef = useRef<Video>(null);
  const [status, setStatus] = useState<AVPlaybackStatusSuccess | null>(null);
  const [progressWidth, setProgressWidth] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);

  const positionMillis = status?.positionMillis ?? 0;
  const durationMillis = status?.durationMillis ?? 0;
  const isPlaying = status?.isPlaying ?? true;
  const isMuted = status?.isMuted ?? true;
  const progress = durationMillis > 0 ? Math.min(1, positionMillis / durationMillis) : 0;
  const progressWidthStyle = useMemo(() => `${progress * 100}%` as const, [progress]);

  const updateStatus = (nextStatus: AVPlaybackStatus) => {
    if (nextStatus.isLoaded) setStatus(nextStatus);
  };

  const seekBy = (deltaMillis: number) => {
    if (!durationMillis) return;
    void videoRef.current?.setPositionAsync(
      getRelativeSeekPosition(positionMillis, deltaMillis, durationMillis),
    );
  };

  const seekFromPress = (event: GestureResponderEvent) => {
    if (!progressWidth || !durationMillis) return;
    const ratio = Math.min(1, Math.max(0, event.nativeEvent.locationX / progressWidth));
    void videoRef.current?.setPositionAsync(Math.round(durationMillis * ratio));
  };

  const captureProgressWidth = (event: LayoutChangeEvent) => {
    setProgressWidth(event.nativeEvent.layout.width);
  };

  return (
    <View style={styles.frame}>
      <Video
        ref={videoRef}
        testID="inline-canvas-video-surface"
        source={{ uri }}
        style={[
          styles.video,
          { transform: [{ scale: CANVAS_VIDEO_CONTENT_SCALE }] },
        ]}
        resizeMode={CANVAS_VIDEO_RESIZE_MODE as ResizeMode}
        useNativeControls={false}
        shouldPlay
        isLooping
        isMuted
        onPlaybackStatusUpdate={updateStatus}
        onError={onError}
      />

      <Pressable
        accessibilityLabel="Toggle video controls"
        accessibilityRole="button"
        style={styles.videoTapTarget}
        onPress={() => setControlsVisible(current => !current)}
      />

      {controlsVisible && <View style={styles.controls}>
        <Pressable
          accessibilityLabel="Seek video"
          accessibilityRole="adjustable"
          style={styles.progressTrack}
          onLayout={captureProgressWidth}
          onPress={seekFromPress}
        >
          <View style={[styles.progressFill, { width: progressWidthStyle }]} />
        </Pressable>
        <Text style={styles.timeText}>
          {formatPlaybackTime(positionMillis)} / {formatPlaybackTime(durationMillis)}
        </Text>

        <View style={styles.controlRow}>
          <TouchableOpacity
            accessibilityLabel="Rewind 10 seconds"
            accessibilityRole="button"
            style={styles.controlButton}
            onPress={() => seekBy(-10_000)}
          >
            <RotateCcw size={22} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityLabel={isPlaying ? 'Pause video' : 'Play video'}
            accessibilityRole="button"
            style={[styles.controlButton, styles.primaryButton]}
            onPress={() => {
              if (isPlaying) void videoRef.current?.pauseAsync();
              else void videoRef.current?.playAsync();
            }}
          >
            {isPlaying
              ? <Pause size={26} color="#FFFFFF" fill="#FFFFFF" />
              : <Play size={26} color="#FFFFFF" fill="#FFFFFF" />}
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityLabel="Forward 10 seconds"
            accessibilityRole="button"
            style={styles.controlButton}
            onPress={() => seekBy(10_000)}
          >
            <RotateCw size={22} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityLabel={isMuted ? 'Unmute video' : 'Mute video'}
            accessibilityRole="button"
            style={styles.controlButton}
            onPress={() => void videoRef.current?.setIsMutedAsync(!isMuted)}
          >
            {isMuted
              ? <VolumeX size={22} color="#FFFFFF" />
              : <Volume2 size={22} color="#FFFFFF" />}
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityLabel="Enter fullscreen"
            accessibilityRole="button"
            style={styles.controlButton}
            onPress={() => void videoRef.current?.presentFullscreenPlayer()}
          >
            <Maximize2 size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '90%',
    height: '85%',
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
  controls: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 14,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: 'rgba(9, 16, 31, 0.76)',
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.34)',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  timeText: {
    marginTop: 5,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'right',
  },
  controlRow: {
    marginTop: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  controlButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  primaryButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
});
