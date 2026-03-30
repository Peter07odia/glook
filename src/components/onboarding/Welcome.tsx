import React, { useCallback, useEffect, useRef } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { IntroSignal } from '../../lib/entryBrand';

const welcomeImage = require('../../../assets/onboarding/afteronboarding.png');

interface WelcomeProps {
  gender: string;
  introSignal?: IntroSignal;
  selectedStyles: string[];
  selectedBrands?: string[];
  onComplete: () => void;
}

export default function Welcome({ onComplete }: WelcomeProps) {
  const hasCompletedRef = useRef(false);

  const handleComplete = useCallback(() => {
    if (hasCompletedRef.current) return;
    hasCompletedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    const timer = setTimeout(handleComplete, 2000);
    return () => clearTimeout(timer);
  }, [handleComplete]);

  return (
    <View style={styles.container}>
      <Image source={welcomeImage} style={styles.image} resizeMode="contain" />

      <SafeAreaView style={styles.buttonSafeArea} edges={['bottom']}>
        <TouchableOpacity
          style={styles.continueButton}
          onPress={handleComplete}
          activeOpacity={0.85}
        >
          <Text style={styles.continueButtonText}>Let's Go</Text>
        </TouchableOpacity>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
    flex: 1,
  },
  buttonSafeArea: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 24,
    paddingBottom: 8,
  },
  continueButton: {
    backgroundColor: '#111827',
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: 'center',
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
