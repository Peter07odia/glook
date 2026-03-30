import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../../lib/appLaunchState';
import { tutorialSteps } from './tutorialSteps';

export function useTutorialState() {
  const [shouldShow, setShouldShow] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const totalSteps = tutorialSteps.length;

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(STORAGE_KEYS.featureTutorialSeen).then((value) => {
      if (mounted) {
        setShouldShow(value !== 'true');
        setLoaded(true);
      }
    });
    return () => { mounted = false; };
  }, []);

  const dismiss = useCallback(async () => {
    setShouldShow(false);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.featureTutorialSeen, 'true');
    } catch {
      // Silently fail — worst case the tutorial shows again
    }
  }, []);

  const next = useCallback(() => {
    if (currentStep >= totalSteps - 1) {
      dismiss();
    } else {
      setCurrentStep((s) => s + 1);
    }
  }, [currentStep, totalSteps, dismiss]);

  const back = useCallback(() => {
    setCurrentStep((s) => Math.max(0, s - 1));
  }, []);

  return {
    shouldShow: loaded && shouldShow,
    currentStep,
    totalSteps,
    step: tutorialSteps[currentStep],
    next,
    back,
    dismiss,
  };
}
