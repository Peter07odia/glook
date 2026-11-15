import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Session, User, AuthError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  verifySignupOtp as verifySignupOtpFn,
  verifyRecoveryOtp as verifyRecoveryOtpFn,
  resendSignupOtp as resendSignupOtpFn,
  requestRecoveryOtp as requestRecoveryOtpFn,
  updatePassword as updatePasswordFn,
} from '../lib/auth/otpAuth';
import {
  fetchProfile as fetchProfileRecord,
  upsertProfile,
  ProfilePartialUpdate,
} from '../services/profileService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { OAuthService, OAuthProvider } from '../services/oauthService';
import { validateEnvironment, logValidationResults } from '../lib/validateEnvironment';
import { AccountDeletionService, AccountDeletionResult } from '../services/accountDeletionService';
import { usePlannerStore } from '../lib/store/plannerStore';
import { widgetAutomationService } from '../services/widgetAutomationService';
import { pushNotificationService } from '../services/pushNotificationService';

const AVATAR_MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp'
};

// Note: Using simplified Supabase OAuth only - no native Google Sign-In needed

// Types
interface AuthContextType {
  // State
  user: User | null;
  session: Session | null;
  isAuthenticated: boolean;
  loading: boolean;

  // Auth Methods
  signIn: (email: string, password: string) => Promise<{ error?: AuthError }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ error?: AuthError }>;
  verifySignupOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;
  verifyRecoveryOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;
  resendSignupOtp: (email: string) => Promise<{ error?: AuthError }>;
  requestRecoveryOtp: (email: string) => Promise<{ error?: AuthError }>;
  updatePassword: (newPassword: string) => Promise<{ error?: AuthError }>;
  signOut: () => Promise<{ error?: AuthError }>;
  signInWithGoogle: () => Promise<{ error?: AuthError }>;
  signInWithApple: () => Promise<{ error?: AuthError }>;

  // OAuth Methods (Simplified Supabase Pattern)
  signInWithOAuth: (provider: OAuthProvider) => Promise<{ error?: AuthError }>;
  handleOAuthCallback: (url: string) => Promise<{ error?: AuthError }>;

  // Profile Methods
  updateProfile: (updates: any) => Promise<{ error?: Error }>;
  getProfile: () => Promise<any>;

  // Account Deletion (App Store Requirement 5.1.1)
  deleteAccount: () => Promise<AccountDeletionResult>;
}

// Create Context
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Provider Props
interface AuthProviderProps {
  children: ReactNode;
}

// Provider Component
export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  // Note: Google Sign-In configuration removed - using simplified Supabase OAuth only

  // Setup deep linking for OAuth callbacks
  useEffect(() => {
    const handleDeepLink = (event: { url: string }) => {
      console.log('🔗 Deep link received:', event.url);

      // Check if this is an OAuth callback
      if (event.url.includes('/auth/callback') || event.url.includes('oauth')) {
        handleOAuthCallback(event.url);
      }
    };

    // Listen for deep links
    const subscription = Linking.addEventListener('url', handleDeepLink);

    // Handle initial URL if app was opened via deep link
    Linking.getInitialURL().then((url) => {
      if (url && (url.includes('/auth/callback') || url.includes('oauth'))) {
        console.log('🔗 Initial deep link URL:', url);
        handleOAuthCallback(url);
      }
    });

    return () => {
      subscription?.remove();
    };
  }, []);

  // Initialize auth state
  useEffect(() => {
    let mounted = true;

    // Get initial session with timeout protection
    const getInitialSession = async () => {
      console.log('🔐 AuthContext: Starting auth initialization...');

      // Validate environment configuration for OAuth
      const envValidation = validateEnvironment();
      if (!envValidation.isValid) {
        console.log('⚠️ AuthContext: Environment validation issues found:');
        logValidationResults(envValidation);

        // Continue with initialization even if validation fails (graceful degradation)
        console.log('🔄 AuthContext: Continuing with initialization despite validation issues...');
      } else {
        console.log('✅ AuthContext: Environment validation passed');
      }

      console.log('✅ AuthContext: Environment variables validated, connecting to Supabase...');
      
      // Started outside the try so a slow (timed-out) session can still be adopted late.
      const sessionPromise = supabase.auth.getSession();
      try {
        // Add timeout to Supabase session check
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Auth session timeout')), 5000)
        );
        
        const { data: { session: initialSession }, error } = await Promise.race([
          sessionPromise,
          timeoutPromise
        ]) as any;
        
        if (mounted) {
          if (error) {
            console.error('⚠️ AuthContext: Error getting initial session:', error);
            await usePlannerStore.getState().setActiveUser(null);
            // Don't throw - continue with no session
          } else {
            console.log('✅ AuthContext: Got initial session:', !!initialSession);
            // Record the user before the planner load, which can be slow or stall.
            setSession(initialSession);
            setUser(initialSession?.user ?? null);
            await usePlannerStore.getState().setActiveUser(initialSession?.user?.id ?? null);
          }
          setLoading(false);
        }
      } catch (error) {
        console.error('❌ AuthContext: Auth initialization error:', error);
        if (mounted) {
          await usePlannerStore.getState().setActiveUser(null);
          // Even on error, stop loading to prevent hanging
          console.log('🔄 AuthContext: Setting loading to false due to error');
          setLoading(false);
        }
        // A slow start (dev builds, cold launches) can outlast the 5s race. Keep the
        // session when it arrives instead of treating the user as signed out.
        sessionPromise
          .then(async ({ data: { session: lateSession } }) => {
            if (!mounted || !lateSession) return;
            console.log('✅ AuthContext: Adopted late initial session');
            setSession(lateSession);
            setUser(lateSession.user ?? null);
            await usePlannerStore.getState().setActiveUser(lateSession.user?.id ?? null);
          })
          .catch(() => {});
      }
    };

    // Add timeout at the function level
    const initWithTimeout = async () => {
      const initPromise = getInitialSession();
      const emergencyTimeout = new Promise<void>((resolve) => 
        setTimeout(() => {
          console.warn('⚠️ AuthContext: Emergency timeout - forcing initialization complete');
          if (mounted) {
            setLoading(false);
          }
          resolve();
        }, 8000)
      );

      await Promise.race([initPromise, emergencyTimeout]);
    };

    initWithTimeout();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        console.log('Auth state changed:', event, session?.user?.email);
        
        if (mounted) {
          setSession(session);
          setUser(session?.user ?? null);
          setLoading(false);
          // Deferred: awaiting work inside onAuthStateChange can deadlock supabase-js's auth lock.
          const plannerUserId = session?.user?.id ?? null;
          setTimeout(() => {
            void usePlannerStore.getState().setActiveUser(plannerUserId).catch(() => {});
          }, 0);

          // Store auth state for offline access
          if (session) {
            await AsyncStorage.setItem('isAuthenticated', 'true');
          } else {
            await AsyncStorage.removeItem('isAuthenticated');
          }
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (loading) return;

    if (user?.id) {
      void pushNotificationService.syncForAuthenticatedUser(user.id).catch((error) => {
        console.warn('Push notification synchronization failed.', {
          message: error instanceof Error ? error.message : String(error),
        });
      });

      void widgetAutomationService.syncForAuthenticatedUser(user.id).catch((error) => {
        console.warn('Widget account synchronization failed.', {
          message: error instanceof Error ? error.message : String(error),
        });
      });
      return;
    }

    void widgetAutomationService.clearForSignedOutUser().catch((error) => {
      console.warn('Widget sign-out cleanup failed.', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }, [loading, user?.id]);

  // iOS: WidgetKit throttles timeline refreshes on physical devices, so the
  // widget can keep rendering a stale "Scheduled" state long after the try-on
  // is ready; app-initiated reloads bypass that budget. Android: the widget
  // never fetches on its own — the app pushing the day's look on foreground
  // is its only way to receive the finished try-on. Refresh every foreground.
  useEffect(() => {
    if (!user?.id) return;
    const userId = user.id;

    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void widgetAutomationService.refreshWidget(userId).catch((error) => {
        console.warn('Widget foreground refresh failed.', {
          message: error instanceof Error ? error.message : String(error),
        });
      });
    });

    return () => subscription.remove();
  }, [user?.id]);

  // Sign In
  const signIn = async (email: string, password: string) => {
    try {
      setLoading(true);
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        console.error('Sign in error:', error);
        return { error };
      }

      return {};
    } catch (error) {
      console.error('Sign in network error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // Sign Up
  const signUp = async (email: string, password: string, fullName?: string) => {
    try {
      setLoading(true);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            full_name: fullName,
          },
        },
      });

      if (error) {
        console.error('Sign up error:', error);
        return { error };
      }

      // If sign up successful but needs email confirmation
      if (data.user && !data.session) {
        console.log('Sign up successful, check email for confirmation');
      }

      return {};
    } catch (error) {
      console.error('Sign up network error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // OTP: verify signup
  const verifySignupOtp = async (email: string, token: string) => {
    try {
      setLoading(true);
      return await verifySignupOtpFn(email, token);
    } catch (error) {
      console.error('Verify signup OTP error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // OTP: verify recovery
  const verifyRecoveryOtp = async (email: string, token: string) => {
    try {
      setLoading(true);
      return await verifyRecoveryOtpFn(email, token);
    } catch (error) {
      console.error('Verify recovery OTP error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // OTP: resend signup code
  const resendSignupOtp = async (email: string) => {
    try {
      return await resendSignupOtpFn(email);
    } catch (error) {
      console.error('Resend signup OTP error:', error);
      return { error: error as AuthError };
    }
  };

  // OTP: request recovery code (forgot password)
  const requestRecoveryOtp = async (email: string) => {
    try {
      return await requestRecoveryOtpFn(email);
    } catch (error) {
      console.error('Request recovery OTP error:', error);
      return { error: error as AuthError };
    }
  };

  // Update password (used after recovery OTP verification)
  const updatePassword = async (newPassword: string) => {
    try {
      setLoading(true);
      return await updatePasswordFn(newPassword);
    } catch (error) {
      console.error('Update password error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // Sign Out
  const signOut = async () => {
    try {
      setLoading(true);
      await pushNotificationService.disableForCurrentUser().catch((error) => {
        console.warn('Push notification sign-out cleanup failed.', {
          message: error instanceof Error ? error.message : String(error),
        });
      });
      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error('Sign out error:', error);
        return { error };
      }

      await usePlannerStore.getState().setActiveUser(null);

      // Clear local storage
      await AsyncStorage.removeItem('isAuthenticated');
      
      return {};
    } catch (error) {
      console.error('Sign out network error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // Google Sign In (Native Google Sign-In + Supabase signInWithIdToken)
  const signInWithGoogle = async () => {
    try {
      setLoading(true);
      console.log('🔐 Starting Google Sign-In with native flow');

      // Use native Google Sign-In with Supabase signInWithIdToken
      const result = await OAuthService.signInWithGoogle();

      if (result.error) {
        console.error('❌ Google sign-in error:', result.error);
        return { error: result.error };
      }

      if (result.user && result.session) {
        console.log('✅ Google sign-in successful');

        // Auth state is automatically updated by Supabase's onAuthStateChange
        // But we can manually update for immediate UI response
        await usePlannerStore.getState().setActiveUser(result.user.id);
        setUser(result.user);
        setSession(result.session);

        // Store auth state for offline access
        await AsyncStorage.setItem('isAuthenticated', 'true');
      }

      return {};
    } catch (error: any) {
      console.error('❌ Google sign-in error:', error);
      return {
        error: {
          message: error.message || 'Google sign-in failed. Please try email sign-in instead.',
          name: 'GoogleSignInError'
        } as AuthError
      };
    } finally {
      setLoading(false);
    }
  };

  // Apple Sign In (Native Apple Authentication + Supabase signInWithIdToken)
  const signInWithApple = async () => {
    try {
      setLoading(true);
      console.log('🍎 Starting Apple Sign-In with native flow');

      // Use native Apple Authentication with Supabase signInWithIdToken
      const result = await OAuthService.signInWithApple();

      if (result.error) {
        console.error('❌ Apple sign-in error:', result.error);
        return { error: result.error };
      }

      if (result.user && result.session) {
        console.log('✅ Apple sign-in successful');

        // Auth state is automatically updated by Supabase's onAuthStateChange
        // But we can manually update for immediate UI response
        await usePlannerStore.getState().setActiveUser(result.user.id);
        setUser(result.user);
        setSession(result.session);

        // Store auth state for offline access
        await AsyncStorage.setItem('isAuthenticated', 'true');
      }

      return {};
    } catch (error: any) {
      console.error('❌ Apple sign-in error:', error);
      return {
        error: {
          message: error.message || 'Apple sign-in failed. Please try email sign-in instead.',
          name: 'AppleSignInError'
        } as AuthError
      };
    } finally {
      setLoading(false);
    }
  };

  // OAuth Sign In (Native Google Sign-In method)
  // This is now simplified as we use native Google Sign-In directly
  const signInWithOAuth = async (provider: OAuthProvider) => {
    if (provider === 'google') {
      // Redirect to the native Google Sign-In method
      return await signInWithGoogle();
    }

    // For other providers (Apple, etc.), can be implemented later
    return {
      error: {
        message: `${provider} OAuth is not yet implemented`,
        name: 'OAuthNotImplemented'
      } as AuthError
    };
  };

  // Handle OAuth Callback (No longer needed for native Google Sign-In)
  // Kept for backward compatibility, but not used with new implementation
  const handleOAuthCallback = async (url: string) => {
    console.log('⚠️ OAuth callback handler called but not needed with native Google Sign-In');
    console.log('🔗 Deep link received:', url);

    // This method is no longer needed as native Google Sign-In doesn't use browser redirects
    // Auth state is handled directly in signInWithGoogle method
    return {};
  };

  // Update Profile
  const updateProfile = async (updates: any) => {
    if (!user) {
      return { error: new Error('No authenticated user') };
    }

    try {
      let finalUpdates = { ...updates };

      // Handle avatar upload if avatar_url is a local file URI
      if (updates.avatar_url && updates.avatar_url.startsWith('file://')) {
        console.log('📸 Uploading avatar image...');

        try {
          const fileUri = updates.avatar_url;
          const sanitizedUri = fileUri.split('?')[0];
          const rawExtension = sanitizedUri.split('.').pop()?.toLowerCase();
          const fileExtension = rawExtension && rawExtension.length <= 5 ? rawExtension : 'jpg';
          const fileName = `avatar-${user.id}-${Date.now()}.${fileExtension}`;
          const contentType = AVATAR_MIME_TYPES[fileExtension] ?? 'image/jpeg';

          console.log('📸 Avatar upload details:', { fileName, fileExtension, contentType, fileUri });

          // Read file using legacy FileSystem API for base64 encoding
          console.log('📄 Reading file using legacy FileSystem API...');
          const fileInfo = await FileSystem.readAsStringAsync(fileUri, {
            encoding: FileSystem.EncodingType.Base64,
          });

          // Convert base64 to Uint8Array for Supabase upload
          const binaryString = atob(fileInfo);
          const uint8Array = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            uint8Array[i] = binaryString.charCodeAt(i);
          }

          console.log('📦 File prepared for upload:', {
            fileName,
            fileExtension,
            arrayBufferSize: uint8Array.byteLength
          });

          // Upload to Supabase Storage using Uint8Array
          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('avatars')
            .upload(fileName, uint8Array, {
              contentType,
              cacheControl: '3600',
              upsert: true,
            });

          if (uploadError) {
            console.error('Avatar upload error:', uploadError);
            return { error: new Error(`Failed to upload avatar: ${uploadError.message}`) };
          }

          // Get public URL
          const { data: urlData } = supabase.storage
            .from('avatars')
            .getPublicUrl(fileName);

          finalUpdates.avatar_url = urlData.publicUrl;
          console.log('✅ Avatar uploaded successfully:', finalUpdates.avatar_url);

        } catch (uploadError) {
          console.error('Avatar upload exception:', uploadError);
          return { error: new Error('Failed to upload avatar image') };
        }
      }

      const partial: ProfilePartialUpdate = {};

      const assignStyle = () => {
        if (!partial.stylePreferences) {
          partial.stylePreferences = {};
        }
        return partial.stylePreferences!;
      };

      if (finalUpdates.gender !== undefined) {
        partial.gender = finalUpdates.gender;
      }

      if (finalUpdates.full_name !== undefined) {
        partial.full_name = finalUpdates.full_name;
      }

      if (finalUpdates.username !== undefined) {
        partial.username = finalUpdates.username;
      }

      if (finalUpdates.phone_number !== undefined) {
        partial.phone_number = finalUpdates.phone_number;
      }

      if (finalUpdates.date_of_birth !== undefined) {
        partial.date_of_birth = finalUpdates.date_of_birth;
      }

      if (finalUpdates.avatar_url !== undefined) {
        partial.avatar_url = finalUpdates.avatar_url;
      }

      if (finalUpdates.stylePreferences) {
        partial.stylePreferences = {
          ...(partial.stylePreferences ?? {}),
          ...finalUpdates.stylePreferences,
        };
      }

      if (Array.isArray(finalUpdates.styles)) {
        assignStyle().styles = finalUpdates.styles;
      }

      if (finalUpdates.fitPreference !== undefined) {
        assignStyle().fitPreference = finalUpdates.fitPreference;
      }

      if (finalUpdates.budgetRange !== undefined) {
        assignStyle().budgetRange = finalUpdates.budgetRange;
      }

      if (finalUpdates.clothingSizes) {
        partial.clothingSizes = finalUpdates.clothingSizes;
      }

      if (finalUpdates.sizes) {
        partial.clothingSizes = {
          ...(partial.clothingSizes ?? {}),
          ...finalUpdates.sizes,
        };
      }

      if (finalUpdates.bodyMeasurements) {
        partial.bodyMeasurements = finalUpdates.bodyMeasurements;
      }

      if (finalUpdates.measurements) {
        partial.bodyMeasurements = {
          ...(partial.bodyMeasurements ?? {}),
          ...finalUpdates.measurements,
        };
      }

      if (finalUpdates.preferredBrands) {
        partial.preferredBrands = finalUpdates.preferredBrands;
      }

      if (finalUpdates.brands) {
        partial.preferredBrands = finalUpdates.brands;
      }

      if (finalUpdates.preferred_brands) {
        partial.preferredBrands = finalUpdates.preferred_brands;
      }

      if (finalUpdates.onboardingCompleted !== undefined) {
        partial.onboardingCompleted = finalUpdates.onboardingCompleted;
      }

      if (finalUpdates.onboarding_completed !== undefined) {
        partial.onboardingCompleted = finalUpdates.onboarding_completed;
      }

      await upsertProfile(user.id, user.email, partial);

      console.log('✅ Profile updated successfully');
      return {};
    } catch (error) {
      console.error('Profile update network error:', error);
      return { error: error as Error };
    }
  };

  // Get Profile
  const getProfile = async () => {
    if (!user) {
      return null;
    }

    try {
      return await fetchProfileRecord(user.id);
    } catch (error) {
      console.error('Get profile error:', error);
      return null;
    }
  };

  // Delete Account (App Store Requirement 5.1.1)
  const deleteAccount = async (): Promise<AccountDeletionResult> => {
    if (!user) {
      return {
        success: false,
        error: 'No authenticated user found',
      };
    }

    try {
      console.log('🗑️ Initiating account deletion for user:', user.id);

      // Call the account deletion service
      const result = await AccountDeletionService.deleteAccount(user.id);

      if (result.success) {
        console.log('✅ Account deletion successful');
        // Clear local state
        setUser(null);
        setSession(null);
        setLoading(false);
      } else {
        console.error('❌ Account deletion failed:', result.error);
      }

      return result;
    } catch (error: any) {
      console.error('❌ Account deletion exception:', error);
      return {
        success: false,
        error: error.message || 'Failed to delete account',
      };
    }
  };

  // Context value
  const value: AuthContextType = {
    user,
    session,
    isAuthenticated: !!session,
    loading,
    signIn,
    signUp,
    verifySignupOtp,
    verifyRecoveryOtp,
    resendSignupOtp,
    requestRecoveryOtp,
    updatePassword,
    signOut,
    signInWithGoogle,
    signInWithApple,
    signInWithOAuth,
    handleOAuthCallback,
    updateProfile,
    getProfile,
    deleteAccount,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// Hook to use auth context
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext; 
