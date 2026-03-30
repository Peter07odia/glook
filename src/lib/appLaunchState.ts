export type LaunchAppState = 'logo' | 'intro' | 'onboarding' | 'auth' | 'main';

export const STORAGE_KEYS = {
  auth: 'isAuthenticated',
  onboardingComplete: 'hasCompletedOnboarding',
  userPreferences: 'userPreferences',
  valueIntroSeen: 'hasSeenValueIntro',
  featureTutorialSeen: 'hasSeenFeatureTutorial',
} as const;

export interface LaunchStateInput {
  hasCompletedOnboarding: boolean;
  isAuthenticated: boolean;
  hasSeenValueIntro: boolean;
  hasStorageError?: boolean;
}

export function resolveLaunchState({
  hasCompletedOnboarding,
  isAuthenticated,
  hasSeenValueIntro,
  hasStorageError = false,
}: LaunchStateInput): LaunchAppState {
  if (hasStorageError) {
    return 'onboarding';
  }

  if (hasCompletedOnboarding) {
    return isAuthenticated ? 'main' : 'auth';
  }

  if (!hasSeenValueIntro) {
    return 'intro';
  }

  // Intro seen but onboarding not complete — authenticate first,
  // then onboarding can persist data to the user's profile.
  return isAuthenticated ? 'onboarding' : 'auth';
}
