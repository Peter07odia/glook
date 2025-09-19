import React from 'react';
import { View, StyleSheet, Text } from 'react-native';
import LottieView from 'lottie-react-native';

interface LottieLoaderProps {
  size?: number;
  text?: string;
  progress?: number;
  animationData?: any;
  style?: any;
  showProgress?: boolean;
}

const LottieLoader: React.FC<LottieLoaderProps> = ({
  size = 120,
  text,
  progress,
  animationData,
  style,
  showProgress = true
}) => {
  const defaultAnimation = require('../../../landing-page-v2/Loading loop animation.json');

  return (
    <View style={[styles.container, style]}>
      <View style={[styles.animationContainer, { width: size, height: size }]}>
        <LottieView
          source={animationData || defaultAnimation}
          autoPlay
          loop
          style={{
            width: size,
            height: size,
          }}
          progress={progress}
        />
      </View>
      
      {text && (
        <Text style={styles.text}>{text}</Text>
      )}
      
      {progress !== undefined && showProgress && (
        <Text style={styles.progressText}>
          {Math.round(progress * 100)}%
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  animationContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6B7280',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  progressText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#E11D48',
    textAlign: 'center',
  },
});

export default LottieLoader;