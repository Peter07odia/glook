import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Video, ResizeMode, type AVPlaybackStatusSuccess } from 'expo-av';

// Skip the black intro frame — adjust if needed
const SKIP_MS = 300;

interface SplashScreenProps {
  onFinish: () => void;
}

export default function CustomSplashScreen({ onFinish }: SplashScreenProps) {
  const [finished, setFinished] = useState(false);
  const [ready, setReady] = useState(false);
  const videoRef = useRef<Video>(null);

  // Emergency timeout — guarantees we never hang on splash
  useEffect(() => {
    const emergency = setTimeout(onFinish, 8000);
    return () => clearTimeout(emergency);
  }, [onFinish]);

  // When the video ends, hold for 600ms then transition
  useEffect(() => {
    if (!finished) return;
    const hold = setTimeout(onFinish, 600);
    return () => clearTimeout(hold);
  }, [finished, onFinish]);

  // Once loaded, seek past the black frame then start playing
  const handleLoad = useCallback(async () => {
    try {
      await videoRef.current?.setPositionAsync(SKIP_MS);
      await videoRef.current?.playAsync();
      setReady(true);
    } catch {
      // Fallback: just play from start
      setReady(true);
    }
  }, []);

  return (
    <View style={styles.container}>
      <Video
        ref={videoRef}
        source={require('../../assets/glook-splash-video.mp4')}
        style={[StyleSheet.absoluteFill, !ready && styles.hidden]}
        resizeMode={ResizeMode.COVER}
        shouldPlay={false}
        isMuted
        isLooping={false}
        onLoad={handleLoad}
        onPlaybackStatusUpdate={(status) => {
          if ((status as AVPlaybackStatusSuccess).didJustFinish) {
            setFinished(true);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  hidden: {
    opacity: 0,
  },
});
