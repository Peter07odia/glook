import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import GenderSelection from './GenderSelection';
import VisualJourney from './VisualJourney';
import BrandSelection from './BrandSelection';
import Welcome from './Welcome';

export type OnboardingStep = 'gender' | 'styles' | 'brands' | 'welcome';

interface OnboardingFlowProps {
  onComplete: () => void;
}

interface UserPreferences {
  gender: string;
  styles: string[];
  brands: string[];
  completed: boolean;
}

export default function OnboardingFlow({ onComplete }: OnboardingFlowProps) {
  const [currentStep, setCurrentStep] = useState<OnboardingStep>('gender');
  const [userPreferences, setUserPreferences] = useState<UserPreferences>({
    gender: '',
    styles: [],
    brands: [],
    completed: false,
  });

  const handleGenderSelect = (gender: string) => {
    setUserPreferences(prev => ({ ...prev, gender }));
    setCurrentStep('styles');
  };

  const handleStylesSelect = (styles: string[]) => {
    setUserPreferences(prev => ({ ...prev, styles }));
    setCurrentStep('brands');
  };

  const handleBrandsSelect = (brands: string[]) => {
    setUserPreferences(prev => ({ ...prev, brands }));
    setCurrentStep('welcome');
  };

  const handleSkip = async (step?: OnboardingStep) => {
    if (step === 'gender') {
      // Skip gender selection, use default and move to styles
      setUserPreferences(prev => ({ ...prev, gender: 'other' }));
      setCurrentStep('styles');
      return;
    }
    
    if (step === 'styles') {
      // Skip styles selection, move to brands
      setCurrentStep('brands');
      return;
    }
    
    if (step === 'brands') {
      // Skip brands selection, move to welcome
      setCurrentStep('welcome');
      return;
    }
    
    // Complete skip - skip entire onboarding
    const defaultPreferences = {
      gender: userPreferences.gender || 'other',
      styles: userPreferences.styles || [],
      brands: userPreferences.brands || [],
      completed: true,
    };

    try {
      await AsyncStorage.setItem('userPreferences', JSON.stringify(defaultPreferences));
      await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
      onComplete();
    } catch (error) {
      console.error('Error saving default preferences:', error);
      onComplete();
    }
  };

  const handleComplete = async () => {
    const finalPreferences = {
      ...userPreferences,
      completed: true,
    };

    try {
      // Save user preferences to AsyncStorage
      await AsyncStorage.setItem('userPreferences', JSON.stringify(finalPreferences));
      await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
      
      // Call the completion callback to navigate to main app
      onComplete();
    } catch (error) {
      console.error('Error saving user preferences:', error);
      // Still proceed to main app even if storage fails
      onComplete();
    }
  };

  const renderCurrentStep = () => {
    switch (currentStep) {
      case 'gender':
        return (
          <GenderSelection
            onGenderSelect={handleGenderSelect}
            onSkip={() => handleSkip('gender')}
          />
        );
      case 'styles':
        return (
          <VisualJourney
            gender={userPreferences.gender}
            onStylesSelect={handleStylesSelect}
            onBack={() => setCurrentStep('gender')}
            onSkip={() => handleSkip('styles')}
          />
        );
      case 'brands':
        return (
          <BrandSelection
            onBrandsSelect={handleBrandsSelect}
            onBack={() => setCurrentStep('styles')}
            onSkip={() => handleSkip('brands')}
          />
        );
      case 'welcome':
        return (
          <Welcome
            gender={userPreferences.gender}
            selectedStyles={userPreferences.styles}
            selectedBrands={userPreferences.brands}
            onComplete={handleComplete}
          />
        );
      default:
        return null;
    }
  };

  return <View style={styles.container}>{renderCurrentStep()}</View>;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
}); 