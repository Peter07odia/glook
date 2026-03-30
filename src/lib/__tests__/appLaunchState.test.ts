import { resolveLaunchState } from '../appLaunchState';

describe('resolveLaunchState', () => {
  it('routes onboarded and authenticated users to main', () => {
    expect(
      resolveLaunchState({
        hasCompletedOnboarding: true,
        isAuthenticated: true,
        hasSeenValueIntro: true,
      })
    ).toBe('main');
  });

  it('routes onboarded but unauthenticated users to auth', () => {
    expect(
      resolveLaunchState({
        hasCompletedOnboarding: true,
        isAuthenticated: false,
        hasSeenValueIntro: true,
      })
    ).toBe('auth');
  });

  it('routes incomplete users with a seen intro back to onboarding', () => {
    expect(
      resolveLaunchState({
        hasCompletedOnboarding: false,
        isAuthenticated: false,
        hasSeenValueIntro: true,
      })
    ).toBe('onboarding');
  });

  it('routes incomplete users without a seen intro to intro', () => {
    expect(
      resolveLaunchState({
        hasCompletedOnboarding: false,
        isAuthenticated: false,
        hasSeenValueIntro: false,
      })
    ).toBe('intro');
  });

  it('falls back to onboarding when storage lookup fails', () => {
    expect(
      resolveLaunchState({
        hasCompletedOnboarding: false,
        isAuthenticated: false,
        hasSeenValueIntro: false,
        hasStorageError: true,
      })
    ).toBe('onboarding');
  });
});
