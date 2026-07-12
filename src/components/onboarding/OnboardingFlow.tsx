import React, { useState, useEffect, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import GenderSelection from './GenderSelection';
import SizeSelection from './SizeSelection';
import VisualJourney from './VisualJourney';
import BrandSelection from './BrandSelection';
import Welcome from './Welcome';
import { useUserStore } from '../../lib/store/userStore';
import { useAuth } from '../../contexts/AuthContext';
import type { IntroSignal } from '../../lib/entryBrand';
import type { ProfilePartialUpdate } from '../../services/profileService';
import {
  extractStylePreferences,
  extractClothingSizes,
  extractPreferredBrands,
  extractBodyMeasurements,
  hasCompletedOnboarding,
  normalizeProfileGender,
} from '../../services/profileService';
import { discoverFeedService } from '../../services/discoverFeedService';
import { prefetchBrands } from '../../lib/services/brandsService';

export type OnboardingStep = 'gender' | 'sizes' | 'styles' | 'brands' | 'welcome';

interface OnboardingFlowProps {
  onComplete: () => void;
  introSignal?: IntroSignal;
}

interface UserPreferences {
  gender: 'male' | 'female' | 'other' | '';
  styles: string[];
  brands: string[];
  sizes?: {
    tops: string;
    bottoms: string;
    shoes: string;
    bottomSizeMode?: 'us' | 'waist';
    fitScale?: 'petite' | 'regular' | 'tall' | 'plus';
    braBand?: string;
    braCup?: string;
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
  bottomSizeMode?: 'us' | 'waist';
  fitScale?: 'petite' | 'regular' | 'tall' | 'plus';
  braBand?: string;
  braCup?: string;
  bust?: string;
  waist?: string;
  hips?: string;
};

const affectsDiscoveryPreferences = (partial: ProfilePartialUpdate): boolean =>
  partial.gender !== undefined ||
  partial.stylePreferences !== undefined ||
  partial.clothingSizes !== undefined ||
  partial.preferredBrands !== undefined;

export default function OnboardingFlow({ onComplete, introSignal }: OnboardingFlowProps) {
  const updateOnboardingProgress = useUserStore((state) => state.updateOnboardingProgress);
  const { updateProfile: authUpdateProfile, getProfile, user } = useAuth();
  const [currentStep, setCurrentStep] = useState<OnboardingStep>('gender');
  const [userPreferences, setUserPreferences] = useState<UserPreferences>({
    gender: '',
    styles: [],
    brands: [],
    completed: false,
  });

  const mapProfileGenderToOnboarding = useCallback((value: string | null | undefined): UserPreferences['gender'] => {
    const normalized = normalizeProfileGender(value);
    if (normalized === 'male' || normalized === 'female') {
      return normalized;
    }
    if (normalized === 'non-binary' || normalized === 'prefer-not-to-say') {
      return 'other';
    }
    return '';
  }, []);

  // Warm the brand list + featured logos while the user walks steps 1-3, so
  // the brands step renders instantly when they reach it.
  useEffect(() => {
    void prefetchBrands();
  }, []);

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
          gender: mapProfileGenderToOnboarding(profile.gender),
          styles: stylePrefs.styles || [],
          brands,
          sizes: hasSizes
            ? {
                tops: sizes.tops ?? '',
                bottoms: sizes.bottoms ?? '',
                shoes: sizes.shoes ?? '',
                bottomSizeMode:
                  sizes.bottomSizeMode === 'us' || sizes.bottomSizeMode === 'waist'
                    ? sizes.bottomSizeMode
                    : undefined,
                fitScale:
                  sizes.fitScale === 'petite' ||
                  sizes.fitScale === 'regular' ||
                  sizes.fitScale === 'tall' ||
                  sizes.fitScale === 'plus'
                    ? sizes.fitScale
                    : undefined,
                braBand: sizes.braBand ? String(sizes.braBand) : undefined,
                braCup: sizes.braCup ? String(sizes.braCup) : undefined,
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
        console.error('Failed to hydrate onboarding from profile:', error);
      }
    };

    hydrateFromProfile();

    return () => {
      isMounted = false;
    };
  }, [getProfile, mapProfileGenderToOnboarding, updateOnboardingProgress, user]);

  const persistProfile = useCallback(
    async (partial: ProfilePartialUpdate) => {
      if (!authUpdateProfile) {
        return;
      }

      try {
        const result = await authUpdateProfile(partial);
        if (result?.error) {
          console.error('Failed to persist onboarding profile data:', result.error);
          return;
        }
        if (affectsDiscoveryPreferences(partial)) {
          await discoverFeedService.invalidateCache();
        }
        await useUserStore.getState().refreshProfile();
      } catch (error) {
        console.error('Error persisting onboarding profile data:', error);
      }
    },
    [authUpdateProfile]
  );

  const handleGenderSelect = (gender: UserPreferences['gender']) => {
    setUserPreferences(prev => ({ ...prev, gender }));
    updateOnboardingProgress({ gender: true });
    void persistProfile({ gender });
    setCurrentStep('sizes');
  };

  const handleSizesSelect = (values: SizeSelectionPayload) => {
    const updateUser = useUserStore.getState().updateUser;

    setUserPreferences(prev => ({
      ...prev,
      sizes: {
        tops: values.tops,
        bottoms: values.bottoms,
        shoes: values.shoes,
        bottomSizeMode: values.bottomSizeMode,
        fitScale: values.fitScale,
        braBand: values.braBand,
        braCup: values.braCup,
      },
      fitPreference: values.fitPreference,
    }));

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
        bottomSizeMode: values.bottomSizeMode ?? null,
        fitScale: values.fitScale ?? null,
        braBand: values.braBand ?? null,
        braCup: values.braCup ?? null,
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
          bottomSizeMode: null,
          fitScale: null,
          braBand: null,
          braCup: null,
        },
        stylePreferences: {
          fitPreference: null,
        },
      });
      setCurrentStep('styles');
      return;
    }

    if (step === 'styles') {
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
      setCurrentStep('brands');
      return;
    }

    if (step === 'brands') {
      setUserPreferences(prev => ({
        ...prev,
        brands: [],
      }));
      updateOnboardingProgress({ brands: false });
      void persistProfile({ preferredBrands: [] });
      setCurrentStep('welcome');
      return;
    }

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
      await AsyncStorage.setItem('userPreferences', JSON.stringify(finalPreferences));
      await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
      updateOnboardingProgress({ welcome: true, completed: true });
      await persistProfile({ onboardingCompleted: true });

      onComplete();
    } catch (error) {
      console.error('Error saving user preferences:', error);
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
            initialValue={userPreferences.gender}
            introSignal={introSignal}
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
              bottomSizeMode: userPreferences.sizes?.bottomSizeMode,
              fitScale: userPreferences.sizes?.fitScale,
              braBand: userPreferences.sizes?.braBand,
              braCup: userPreferences.sizes?.braCup,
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
            initialSelectedStyles={userPreferences.styles}
            onStylesSelect={handleStylesSelect}
            onBack={() => setCurrentStep('sizes')}
            onSkip={() => handleSkip('styles')}
          />
        );
      case 'brands':
        return (
          <BrandSelection
            initialSelectedBrands={userPreferences.brands}
            onBrandsSelect={handleBrandsSelect}
            onBack={() => setCurrentStep('styles')}
            onSkip={() => handleSkip('brands')}
          />
        );
      case 'welcome':
        return (
          <Welcome
            gender={userPreferences.gender}
            introSignal={introSignal}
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
