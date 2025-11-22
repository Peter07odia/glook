import React, { useState, useEffect, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import GenderSelection from './GenderSelection';
import SizeSelection from './SizeSelection';
import VisualJourney from './VisualJourney';
import BudgetSelection from './BudgetSelection';
import BrandSelection from './BrandSelection';
import Welcome from './Welcome';
import { useUserStore } from '../../lib/store/userStore';
import { useAuth } from '../../contexts/AuthContext';
import type { ProfilePartialUpdate } from '../../services/profileService';
import {
  extractStylePreferences,
  extractClothingSizes,
  extractPreferredBrands,
  extractBodyMeasurements,
  hasCompletedOnboarding,
} from '../../services/profileService';

export type OnboardingStep = 'gender' | 'sizes' | 'styles' | 'budget' | 'brands' | 'welcome';

interface OnboardingFlowProps {
  onComplete: () => void;
}

interface UserPreferences {
  gender: string;
  styles: string[];
  brands: string[];
  sizes?: {
    tops: string;
    bottoms: string;
    shoes: string;
  };
  fitPreference?: 'tight' | 'regular' | 'relaxed' | 'oversized';
  budgetRange?: string;
  completed: boolean;
}

type SizeSelectionPayload = {
  tops: string;
  bottoms: string;
  shoes: string;
  fitPreference: 'tight' | 'regular' | 'relaxed' | 'oversized';
  // Optional female-specific measurements
  bust?: string;
  waist?: string;
  hips?: string;
};

export default function OnboardingFlow({ onComplete }: OnboardingFlowProps) {
  const updateOnboardingProgress = useUserStore((state) => state.updateOnboardingProgress);
  const { updateProfile: authUpdateProfile, getProfile, user } = useAuth();
  const [currentStep, setCurrentStep] = useState<OnboardingStep>('gender');
  const [userPreferences, setUserPreferences] = useState<UserPreferences>({
    gender: '',
    styles: [],
    brands: [],
    completed: false,
  });

  useEffect(() => {
    let isMounted = true;

    const hydrateFromProfile = async () => {
      if (!getProfile || !user) {
        return;
      }

      try {
        const profile = await getProfile();
        if (!profile || !isMounted) {
          return;
        }

        const stylePrefs = extractStylePreferences(profile);
        const sizes = extractClothingSizes(profile);
        const brands = extractPreferredBrands(profile);
        const measurements = extractBodyMeasurements(profile);

        const hasSizes = Boolean(sizes.tops || sizes.bottoms || sizes.shoes);
        const nextPreferences: UserPreferences = {
          gender: profile.gender || '',
          styles: stylePrefs.styles || [],
          brands,
          sizes: hasSizes
            ? {
                tops: sizes.tops ?? '',
                bottoms: sizes.bottoms ?? '',
                shoes: sizes.shoes ?? '',
              }
            : undefined,
          fitPreference: stylePrefs.fitPreference ?? undefined,
          budgetRange: stylePrefs.budgetRange ?? undefined,
          completed: hasCompletedOnboarding(profile),
        };

        setUserPreferences(nextPreferences);

        updateOnboardingProgress({
          gender: Boolean(nextPreferences.gender),
          sizes: Boolean(
            hasSizes &&
            nextPreferences.fitPreference
          ),
          styles: nextPreferences.styles.length > 0,
          budget: Boolean(nextPreferences.budgetRange),
          brands: nextPreferences.brands.length > 0,
          welcome: hasCompletedOnboarding(profile),
          completed: hasCompletedOnboarding(profile),
        });

        if (measurements && Object.values(measurements).some(Boolean)) {
          useUserStore.getState().updateUser({
            measurements,
          });
        }
      } catch (error) {
        console.error('❌ Failed to hydrate onboarding from profile:', error);
      }
    };

    hydrateFromProfile();

    return () => {
      isMounted = false;
    };
  }, [getProfile, updateOnboardingProgress, user]);

  const persistProfile = useCallback(
    async (partial: ProfilePartialUpdate) => {
      if (!authUpdateProfile) {
        return;
      }

      try {
        console.log('📝 Persisting onboarding profile data:', partial);
        const result = await authUpdateProfile(partial);
        if (result?.error) {
          console.error('❌ Failed to persist onboarding profile data:', result.error);
        }
      } catch (error) {
        console.error('❌ Error persisting onboarding profile data:', error);
      }
    },
    [authUpdateProfile]
  );

  const handleGenderSelect = (gender: string) => {
    setUserPreferences(prev => ({ ...prev, gender }));
    updateOnboardingProgress({ gender: true });
    void persistProfile({ gender });
    setCurrentStep('sizes');
  };

  const handleSizesSelect = (values: SizeSelectionPayload) => {
    const updateUser = useUserStore.getState().updateUser;

    // Update user preferences with sizes
    setUserPreferences(prev => ({
      ...prev,
      sizes: {
        tops: values.tops,
        bottoms: values.bottoms,
        shoes: values.shoes,
      },
      fitPreference: values.fitPreference,
    }));

    // Update user store with measurements if provided (female-specific)
    if (values.bust || values.waist || values.hips) {
      updateUser({
        measurements: {
          bust: values.bust,
          waist: values.waist,
          hips: values.hips,
        },
      });
    }

    void persistProfile({
      clothingSizes: {
        tops: values.tops,
        bottoms: values.bottoms,
        shoes: values.shoes,
      },
      bodyMeasurements:
        values.bust || values.waist || values.hips
          ? {
              bust: values.bust ?? null,
              waist: values.waist ?? null,
              hips: values.hips ?? null,
            }
          : undefined,
      stylePreferences: {
        fitPreference: values.fitPreference,
      },
    });

    updateOnboardingProgress({ sizes: true });
    setCurrentStep('styles');
  };

  const handleStylesSelect = (styles: string[]) => {
    setUserPreferences(prev => ({ ...prev, styles }));
    updateOnboardingProgress({ styles: styles.length > 0 });
    void persistProfile({
      stylePreferences: {
        styles,
      },
    });
    setCurrentStep('budget');
  };

  const handleBudgetSelect = (budgetRange: string) => {
    setUserPreferences(prev => ({ ...prev, budgetRange }));
    updateOnboardingProgress({ budget: true });
    void persistProfile({
      stylePreferences: {
        budgetRange,
      },
    });
    setCurrentStep('brands');
  };

  const handleBrandsSelect = (brands: string[]) => {
    setUserPreferences(prev => ({ ...prev, brands }));
    updateOnboardingProgress({ brands: brands.length > 0 });
    void persistProfile({ preferredBrands: brands });
    setCurrentStep('welcome');
  };

  const handleSkip = async (step?: OnboardingStep) => {
    if (step === 'gender') {
      // Skip gender selection, use default and move to styles
      setUserPreferences(prev => ({ ...prev, gender: prev.gender || 'other' }));
      updateOnboardingProgress({ gender: false });
      void persistProfile({ gender: 'prefer-not-to-say' });
      setCurrentStep('sizes');
      return;
    }

    if (step === 'sizes') {
      setUserPreferences(prev => ({
        ...prev,
        sizes: undefined,
        fitPreference: undefined,
      }));
      updateOnboardingProgress({ sizes: false });
      void persistProfile({
        clothingSizes: {
          tops: null,
          bottoms: null,
          shoes: null,
        },
        stylePreferences: {
          fitPreference: null,
        },
      });
      setCurrentStep('styles');
      return;
    }

    if (step === 'styles') {
      // Skip styles selection, move to brands
      setUserPreferences(prev => ({
        ...prev,
        styles: [],
      }));
      updateOnboardingProgress({ styles: false });
      void persistProfile({
        stylePreferences: {
          styles: [],
        },
      });
      setCurrentStep('budget');
      return;
    }

    if (step === 'budget') {
      setUserPreferences(prev => ({
        ...prev,
        budgetRange: undefined,
      }));
      updateOnboardingProgress({ budget: false });
      void persistProfile({
        stylePreferences: {
          budgetRange: null,
        },
      });
      setCurrentStep('brands');
      return;
    }

    if (step === 'brands') {
      // Skip brands selection, move to welcome
      setUserPreferences(prev => ({
        ...prev,
        brands: [],
      }));
      updateOnboardingProgress({ brands: false });
      void persistProfile({ preferredBrands: [] });
      setCurrentStep('welcome');
      return;
    }
    
    // Complete skip - skip entire onboarding
    const defaultPreferences = {
      gender: userPreferences.gender || 'other',
      styles: userPreferences.styles || [],
      brands: userPreferences.brands || [],
      sizes: userPreferences.sizes,
      fitPreference: userPreferences.fitPreference,
      budgetRange: userPreferences.budgetRange,
      completed: true,
    };

    try {
      await AsyncStorage.setItem('userPreferences', JSON.stringify(defaultPreferences));
      await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
      updateOnboardingProgress({
        welcome: true,
        completed: true,
      });
      void persistProfile({ onboardingCompleted: true });
      onComplete();
    } catch (error) {
      console.error('Error saving default preferences:', error);
      updateOnboardingProgress({
        welcome: true,
        completed: true,
      });
      void persistProfile({ onboardingCompleted: true });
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
      updateOnboardingProgress({ welcome: true, completed: true });
      await persistProfile({ onboardingCompleted: true });
      
      // Call the completion callback to navigate to main app
      onComplete();
    } catch (error) {
      console.error('Error saving user preferences:', error);
      // Still proceed to main app even if storage fails
      updateOnboardingProgress({ welcome: true, completed: true });
      await persistProfile({ onboardingCompleted: true });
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
      case 'sizes':
        return (
          <SizeSelection
            gender={userPreferences.gender as 'male' | 'female' | 'other'}
            initialValues={{
              tops: userPreferences.sizes?.tops,
              bottoms: userPreferences.sizes?.bottoms,
              shoes: userPreferences.sizes?.shoes,
              fitPreference: userPreferences.fitPreference,
            }}
            onSubmit={handleSizesSelect}
            onBack={() => setCurrentStep('gender')}
            onSkip={() => handleSkip('sizes')}
          />
        );
      case 'styles':
        return (
          <VisualJourney
            gender={userPreferences.gender}
            onStylesSelect={handleStylesSelect}
            onBack={() => setCurrentStep('sizes')}
            onSkip={() => handleSkip('styles')}
          />
        );
      case 'budget':
        return (
          <BudgetSelection
            initialValue={userPreferences.budgetRange}
            onSubmit={handleBudgetSelect}
            onBack={() => setCurrentStep('styles')}
            onSkip={() => handleSkip('budget')}
          />
        );
      case 'brands':
        return (
          <BrandSelection
            onBrandsSelect={handleBrandsSelect}
            onBack={() => setCurrentStep('budget')}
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
