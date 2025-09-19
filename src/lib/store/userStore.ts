import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StylePreference } from '../userPreferences';

export interface OnboardingProgress {
  gender?: boolean;
  styles?: boolean;
  brands?: boolean;
  welcome?: boolean;
  completed?: boolean;
  lastPromptShown?: string;
  promptCount?: number;
}

export interface User {
  id?: string;
  name: string;
  email?: string;
  gender?: 'male' | 'female' | 'other';
  styles?: string[];
  brands?: string[];
  sizes?: {
    tops?: string;
    bottoms?: string;
    shoes?: string;
  };
  avatarUrl?: string;
  isAuthenticated: boolean;
  onboardingProgress?: OnboardingProgress;
}

export interface UserState {
  user: User | null;
  preferences: StylePreference | null;
  loading: boolean;
  error: string | null;
  setUser: (user: User | null) => void;
  updateUser: (userData: Partial<User>) => void;
  setPreferences: (preferences: StylePreference | null) => void;
  updatePreferences: (preferencesData: Partial<StylePreference>) => void;
  updateOnboardingProgress: (progress: Partial<OnboardingProgress>) => void;
  shouldShowOnboarding: () => boolean;
  shouldShowPrompt: () => boolean;
  markPromptShown: () => void;
  getOnboardingCompletionPercentage: () => number;
  signOut: () => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
}

export const useUserStore = create<UserState>()(
  persist(
    (set) => ({
      user: null,
      preferences: null,
      loading: false,
      error: null,
      
      setUser: (user) => set({ user, error: null }),
      
      updateUser: (userData) => 
        set((state) => ({
          user: state.user ? { ...state.user, ...userData } : null,
          error: null,
        })),
      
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
          user: state.user ? {
            ...state.user,
            onboardingProgress: {
              ...state.user.onboardingProgress,
              ...progress,
            }
          } : null,
          error: null,
        })),

      shouldShowOnboarding: () => {
        const state = useUserStore.getState();
        if (!state.user) return true;
        return !state.user.onboardingProgress?.completed;
      },

      shouldShowPrompt: () => {
        const state = useUserStore.getState();
        if (!state.user?.onboardingProgress) return true;
        
        const progress = state.user.onboardingProgress;
        const today = new Date().toDateString();
        
        // Don't show if completed or already prompted today or prompted more than 3 times
        if (progress.completed || 
            progress.lastPromptShown === today || 
            (progress.promptCount || 0) >= 3) {
          return false;
        }
        
        // Show if user has been using app but hasn't completed onboarding
        return state.user.isAuthenticated && !progress.completed;
      },

      markPromptShown: () =>
        set((state) => ({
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
        if (!state.user?.onboardingProgress) return 0;
        
        const progress = state.user.onboardingProgress;
        const steps = ['gender', 'styles', 'brands', 'welcome'];
        const completedSteps = steps.filter(step => progress[step as keyof OnboardingProgress]);
        
        return Math.round((completedSteps.length / steps.length) * 100);
      },

      signOut: () => 
        set({ 
          user: null,
          error: null,
        }),
      
      setLoading: (loading) => set({ loading }),
      
      setError: (error) => set({ error, loading: false }),
    }),
    {
      name: 'user-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ 
        user: state.user,
        preferences: state.preferences,
      }),
    }
  )
); 