import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Animated,
  Image,
  Dimensions,
} from 'react-native';
import { Video, ResizeMode } from 'expo-av';

const { height } = Dimensions.get('window');

interface WelcomeProps {
  gender: string;
  selectedStyles: string[];
  selectedBrands?: string[];
  onComplete: () => void;
}

export default function Welcome({ gender, selectedStyles, selectedBrands = [], onComplete }: WelcomeProps) {
  const [fadeAnim] = useState(new Animated.Value(0));
  const [slideAnim] = useState(new Animated.Value(50));
  const [showFallbackImage, setShowFallbackImage] = useState(true);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 1000,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const handleGetStarted = () => {
    // Add any final setup logic here
    onComplete();
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Blurred cover to hide letterboxing */}
      <Image
        source={require('../../../assets/welcome-screen.png')}
        style={styles.backgroundCover}
        resizeMode="cover"
        blurRadius={20}
      />

      {/* Full Screen Welcome Video */}
      <Video
        source={require('../../../assets/welcome-video.mp4')}
        style={styles.backgroundVideo}
        resizeMode={ResizeMode.CONTAIN}
        shouldPlay
        isLooping
        isMuted
        onReadyForDisplay={() => setShowFallbackImage(false)}
        onError={error => {
          console.error('Error loading welcome video', error);
          setShowFallbackImage(true);
        }}
      />

      {/* Fallback Image while video loads or if it fails */}
      {showFallbackImage && (
        <Image
          source={require('../../../assets/welcome-screen.png')}
          style={styles.backgroundImage}
          resizeMode="contain"
        />
      )}
      
      {/* Top Welcome Text */}
      <Animated.View
        style={[
          styles.headingOverlay,
          {
            opacity: fadeAnim,
          },
        ]}
      >
        <Text style={styles.welcomeHeading}>Welcome to</Text>
        <Text style={styles.welcomeBrand}>COLORS OF LIFE</Text>
      </Animated.View>

      {/* Overlay Content */}
      <Animated.View 
        style={[
          styles.overlay,
          {
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          },
        ]}
      >
        {/* Get Started Button */}
        <TouchableOpacity style={styles.buttonContainer} onPress={handleGetStarted}>
          <View style={styles.button}>
            <Text style={styles.buttonText}>Start Exploring</Text>
            <Text style={styles.buttonEmoji}>✨</Text>
          </View>
        </TouchableOpacity>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  backgroundCover: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  backgroundVideo: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1,
  },
  backgroundImage: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 2,
  },
  overlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 24,
    paddingBottom: 48,
    zIndex: 3,
    justifyContent: 'flex-end',
  },
  buttonContainer: {
    width: '100%',
    marginBottom: 0,
  },
  headingOverlay: {
    position: 'absolute',
    top: height * 0.2,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 3,
    paddingHorizontal: 24,
  },
  welcomeHeading: {
    fontSize: 20,
    color: '#FFFFFF',
    fontWeight: '600',
    letterSpacing: 1,
    },
  welcomeBrand: {
    fontSize: 32,
    color: '#FFFFFF',
    fontWeight: 'bold',
    letterSpacing: 4,
    marginTop: 4,
  },
  button: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 32,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  buttonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#7928CA',
    marginRight: 8,
  },
  buttonEmoji: {
    fontSize: 18,
  },
}); 
