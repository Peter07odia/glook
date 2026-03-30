import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../../lib/appLaunchState';

/**
 * Hook for Tier 2 contextual feature tips.
 * Each tip is shown once, only after the Tier 1 tab tour is completed.
 */
export function useFeatureTip(tipId: string) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const [tourSeen, tipSeen] = await AsyncStorage.multiGet([
          STORAGE_KEYS.featureTutorialSeen,
          `tip_${tipId}`,
        ]);

        if (!mounted) return;

        const tourCompleted = tourSeen[1] === 'true';
        const alreadyDismissed = tipSeen[1] === 'true';

        // Only show if tab tour is done AND this tip hasn't been seen
        if (tourCompleted && !alreadyDismissed) {
          setVisible(true);
        }
      } catch {
        // Don't show tip on error — safe default
      }
    })();

    return () => { mounted = false; };
  }, [tipId]);

  const dismiss = useCallback(async () => {
    setVisible(false);
    try {
      await AsyncStorage.setItem(`tip_${tipId}`, 'true');
    } catch {
      // Silently fail
    }
  }, [tipId]);

  return { visible, dismiss };
}
