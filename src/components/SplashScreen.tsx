import React, { useEffect, useState } from 'react';
import { View, Image, StyleSheet, Dimensions, Text } from 'react-native';

const { width, height } = Dimensions.get('window');

interface SplashScreenProps {
  onFinish: () => void;
}

export default function CustomSplashScreen({ onFinish }: SplashScreenProps) {
  const [isReady, setIsReady] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);

  useEffect(() => {
    console.log('✅ SplashScreen: Component mounted, starting initialization...');
    
    // Mark component as ready after a brief delay
    const readyTimer = setTimeout(() => {
      setIsReady(true);
    }, 500);

    return () => clearTimeout(readyTimer);
  }, []);

  useEffect(() => {
    console.log('🔍 SplashScreen: Timer effect triggered', { isReady, imageLoaded });

    if (!isReady || !imageLoaded) {
      console.log('⏳ SplashScreen: Not ready yet, waiting...', { isReady, imageLoaded });
      return;
    }

    console.log('✅ SplashScreen: Ready to proceed, starting timer...');

    // Auto-hide splash screen after 2 seconds (reduced for faster debugging)
    const timer = setTimeout(async () => {
      console.log('✅ SplashScreen: Timer triggered after 2 seconds');
      console.log('✅ SplashScreen: Calling onFinish callback...');
      try {
        onFinish();
        console.log('✅ SplashScreen: onFinish called successfully');
      } catch (error) {
        console.error('❌ SplashScreen: Error calling onFinish:', error);
      }
    }, 2000);

    // Emergency timeout - CRITICAL for production builds
    const emergencyTimer = setTimeout(() => {
      console.warn('⚠️ SplashScreen: Emergency timeout after 8 seconds - forcing progression');
      try {
        onFinish();
      } catch (error) {
        console.error('❌ SplashScreen: Error in emergency timeout:', error);
      }
    }, 8000);

    console.log('✅ SplashScreen: Timers set (2s normal, 8s emergency)');

    return () => {
      console.log('🧹 SplashScreen: Component unmounting, clearing timers');
      clearTimeout(timer);
      clearTimeout(emergencyTimer);
    };
  }, [isReady, imageLoaded, onFinish]);

  const handleImageLoad = () => {
    console.log('✅ SplashScreen: Splash image loaded successfully');
    setImageLoaded(true);
  };

  const handleImageError = (error: any) => {
    console.warn('⚠️ SplashScreen: Error loading splash image:', error);
    // Still allow progression even if image fails to load
    setImageLoaded(true);
  };

  return (
    <View style={styles.container}>
      <View style={styles.imageContainer}>
        <Image
          source={require('../../assets/splash.png')}
          style={styles.splashImage}
          resizeMode="contain"
          onLoad={handleImageLoad}
          onError={handleImageError}
        />
        {!imageLoaded && (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>Loading...</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF', // Match native splash background (white)
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageContainer: {
    zIndex: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 4.65,
    elevation: 8,
    minHeight: 100,
    minWidth: 100,
  },
  splashImage: {
    width: width * 0.8,
    height: height * 0.6,
    maxWidth: 400,
    maxHeight: 400,
  },
  loadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
  },
  loadingText: {
    fontSize: 16,
    color: '#7928CA',
    fontWeight: '600',
  },
}); 