import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StylePreference } from '../userPreferences';
import { supabase } from '../supabase';
import {
  fetchProfile,
  extractStylePreferences,
  extractClothingSizes,
  extractPreferredBrands,
  extractBodyMeasurements,
  extractFavoriteColors,
  hasCompletedOnboarding,
  normalizeProfileGender,
} from '@/services/profileService';

export interface OnboardingProgress {
  gender?: boolean;
  sizes?: boolean;
  styles?: boolean;
  colors?: boolean;
  budget?: boolean;
  brands?: boolean;
  occasions?: boolean;
  bodyType?: boolean;
  shoppingHabits?: boolean;
  styleGoals?: boolean;
  welcome?: boolean;
  completed?: boolean;
  lastPromptShown?: string;
  promptCount?: number;
}

export interface User {
  id?: string;
  name: string;
  email?: string;
  gender?: 'male' | 'female' | 'non-binary' | 'prefer-not-to-say' | null;
  styles?: string[];
  brands?: string[];
  sizes?: {
    tops?: string;
    bottoms?: string;
    shoes?: string;
  };
  measurements?: {
    // Female-specific measurements
    bust?: string;
    waist?: string;
    hips?: string;
    // Male-specific measurements
    chest?: string;
    neck?: string;
    // Shared measurements
    inseam?: string;
  };
  fitPreference?: 'tight' | 'regular' | 'relaxed' | 'oversized';
  favoriteColors?: string[];
  avoidColors?: string[];
  occasions?: string[];
  budgetRange?: string;
  shoppingFrequency?: string;
  sustainability?: 'high' | 'medium' | 'low';
  bodyType?: string;
  styleGoals?: string[];
  avatarUrl?: string;
  isAuthenticated: boolean;
  onboardingProgress?: OnboardingProgress;
  subscription_tier?: 'free' | 'pro';
  introPeriodExpiresAt?: string | null;
  currentPlanStartedAt?: string | null;
  isPremium?: boolean;
}

export interface UserState {
  user: User | null;
  onboardingProgress: OnboardingProgress;
  preferences: StylePreference | null;
  loading: boolean;
  error: string | null;
  setUser: (user: User | null) => void;
  updateUser: (userData: Partial<User>) => void;
  setPreferences: (preferences: StylePreference | null) => void;
  updatePreferences: (preferencesData: Partial<StylePreference>) => void;
  updateOnboardingProgress: (progress: Partial<OnboardingProgress>) => void;
  resetOnboardingProgress: () => void;
  shouldShowOnboarding: () => boolean;
  shouldShowPrompt: () => boolean;
  markPromptShown: () => void;
  getOnboardingCompletionPercentage: () => number;
  signOut: () => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  refreshProfile: () => Promise<User | null>;
}

type PersistedUserState = Pick<
  UserState,
  'user' | 'preferences' | 'onboardingProgress'
>;

export const useUserStore = create<UserState>()(
  persist<UserState, [], [], PersistedUserState>(
    (set) => ({
      user: null,
      onboardingProgress: {},
      preferences: null,
      loading: false,
      error: null,
      
      setUser: (user) => set({
        user,
        onboardingProgress: user?.onboardingProgress || {},
        error: null,
      }),
      
      updateUser: (userData) => 
        set((state) => {
          const updatedUser = state.user ? { ...state.user, ...userData } : null;
          return {
            user: updatedUser,
            onboardingProgress: updatedUser?.onboardingProgress || state.onboardingProgress,
            error: null,
          };
        }),
      
      setPreferences: (preferences) => set({ preferences, error: null }),
      
      updatePreferences: (preferencesData) =>
        set((state) => ({
          preferences: state.preferences 
            ? { ...state.preferences, ...preferencesData } 
            : preferencesData as StylePreference,
          error: null,
        })),
      
      updateOnboardingProgress: (progress) =>
        set((state) => ({
          onboardingProgress: {
            ...state.onboardingProgress,
            ...progress,
          },
          user: state.user ? {
            ...state.user,
            onboardingProgress: {
              ...state.user.onboardingProgress,
              ...progress,
            }
          } : null,
          error: null,
        })),

      resetOnboardingProgress: () =>
        set((state) => ({
          onboardingProgress: {},
          user: state.user ? {
            ...state.user,
            onboardingProgress: {},
          } : null,
        })),

      shouldShowOnboarding: () => {
        const state = useUserStore.getState();
        const progress = state.onboardingProgress || state.user?.onboardingProgress;
        if (!progress) return true;
        return !progress.completed;
      },

      shouldShowPrompt: () => {
        const state = useUserStore.getState();
        const progress = state.onboardingProgress || state.user?.onboardingProgress;
        if (!progress) return true;
        const today = new Date().toDateString();
        
        // Don't show if completed or already prompted today or prompted more than 3 times
        if (progress.completed || 
            progress.lastPromptShown === today || 
            (progress.promptCount || 0) >= 3) {
          return false;
        }
        
        // Show if user has been using app but hasn't completed onboarding
        const isAuthenticated = state.user?.isAuthenticated ?? false;
        return isAuthenticated && !progress.completed;
      },

      markPromptShown: () =>
        set((state) => ({
          onboardingProgress: {
            ...state.onboardingProgress,
            lastPromptShown: new Date().toDateString(),
            promptCount: (state.onboardingProgress?.promptCount || 0) + 1,
          },
          user: state.user ? {
            ...state.user,
            onboardingProgress: {
              ...state.user.onboardingProgress,
              lastPromptShown: new Date().toDateString(),
              promptCount: (state.user.onboardingProgress?.promptCount || 0) + 1,
            }
          } : null,
        })),

      getOnboardingCompletionPercentage: () => {
        const state = useUserStore.getState();
        const progress = state.onboardingProgress || state.user?.onboardingProgress;
        if (!progress) return 0;

        const steps: (keyof OnboardingProgress)[] = [
          'gender',
          'sizes',
          'styles',
          'brands',
          'welcome',
        ];

        const completedSteps = steps.filter((step) => progress[step]);
        const percentage = Math.round((completedSteps.length / steps.length) * 100);

        return Number.isNaN(percentage) ? 0 : percentage;
      },

      signOut: () => 
        set({ 
          user: null,
          onboardingProgress: {},
          error: null,
        }),
      
      setLoading: (loading) => set({ loading }),
      
      setError: (error) => set({ error, loading: false }),

      refreshProfile: async () => {
        set({ loading: true, error: null });

        try {
          const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
          if (sessionError) {
            throw sessionError;
          }

          const authUser = sessionData.session?.user;

          if (!authUser) {
            set({ user: null, onboardingProgress: {}, loading: false });
            return null;
          }

          const profile = await fetchProfile(authUser.id);

          const stylePrefs = profile ? extractStylePreferences(profile) : { styles: [], fitPreference: null, budgetRange: null };
          const sizes = profile ? extractClothingSizes(profile) : { tops: null, bottoms: null, shoes: null };
          const brands = profile ? extractPreferredBrands(profile) : [];

          const rawMeasurements = profile ? extractBodyMeasurements(profile) : undefined;
          const measurements = rawMeasurements && Object.keys(rawMeasurements).length > 0
            ? Object.fromEntries(
                Object.entries(rawMeasurements).filter(([, value]) => value !== null && value !== undefined && value !== '')
                  .map(([key, value]) => [key, String(value)])
              ) as User['measurements']
            : undefined;

          const favoriteColors = extractFavoriteColors(profile);
          const normalizedGender = normalizeProfileGender(profile?.gender ?? undefined);
          const appGender = normalizedGender && [
            'male',
            'female',
            'non-binary',
            'prefer-not-to-say',
          ].includes(normalizedGender)
            ? normalizedGender as User['gender']
            : undefined;

          const onboardingCompleted = profile ? hasCompletedOnboarding(profile) : false;

          const baseUser: User = {
            id: authUser.id,
            name:
              profile?.full_name ||
              (authUser.user_metadata?.full_name as string | undefined) ||
              authUser.email?.split('@')[0] ||
              'Guest User',
            email: profile?.email ?? authUser.email ?? undefined,
            gender: appGender,
            styles: stylePrefs.styles ?? [],
            favoriteColors,
            brands,
            sizes: {
              tops: sizes.tops ?? undefined,
              bottoms: sizes.bottoms ?? undefined,
              shoes: sizes.shoes ?? undefined,
            },
            measurements,
            fitPreference: stylePrefs.fitPreference ?? undefined,
            budgetRange: stylePrefs.budgetRange ?? undefined,
            onboardingProgress: {
              completed: onboardingCompleted,
            },
            avatarUrl: profile?.avatar_url ?? undefined,
            isAuthenticated: true,
            subscription_tier:
              profile?.subscription_tier === 'pro' ? 'pro' : 'free',
            introPeriodExpiresAt: profile?.intro_period_expires_at ?? null,
            currentPlanStartedAt: profile?.current_plan_started_at ?? null,
            isPremium: profile?.is_premium ?? false,
          };

          set((state) => {
            const nextOnboardingProgress: OnboardingProgress = {
              ...state.onboardingProgress,
              completed: onboardingCompleted,
            };

            return {
              user: {
                ...(state.user ?? {}),
                ...baseUser,
                onboardingProgress: nextOnboardingProgress,
              },
              onboardingProgress: nextOnboardingProgress,
              loading: false,
              error: null,
            };
          });

          return useUserStore.getState().user;
        } catch (error) {
          console.error('❌ Failed to refresh profile:', error);
          set({
            loading: false,
            error: error instanceof Error ? error.message : 'Failed to refresh profile',
          });
          return null;
        }
      },
    }),
    {
      name: 'user-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ 
        user: state.user,
        preferences: state.preferences,
        onboardingProgress: state.onboardingProgress,
      }),
    }
  )
);
