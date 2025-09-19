import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Session, User, AuthError } from '@supabase/supabase-js';
import { supabase, getUserProfile } from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { OAuthService, OAuthProvider } from '../services/oauthService';

// Conditionally import Google Sign-In to prevent crashes in Expo Go
let GoogleSignin: any = null;
let statusCodes: any = null;

try {
  // Only import if not in Expo Go
  const isExpoGo = Constants.executionEnvironment === 'standalone' ? false : __DEV__;
  if (!isExpoGo) {
    const googleSignInModule = require('@react-native-google-signin/google-signin');
    GoogleSignin = googleSignInModule.GoogleSignin;
    statusCodes = googleSignInModule.statusCodes;
  }
} catch (error) {
  console.log('ℹ️ Google Sign-In module not available (expected in Expo Go)');
}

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
  signOut: () => Promise<{ error?: AuthError }>;
  signInWithGoogle: () => Promise<{ error?: AuthError }>;

  // OAuth Methods (New BFF Pattern)
  signInWithOAuth: (provider: OAuthProvider) => Promise<{ error?: AuthError }>;
  handleOAuthCallback: (url: string) => Promise<{ error?: AuthError }>;

  // Profile Methods
  updateProfile: (updates: any) => Promise<{ error?: Error }>;
  getProfile: () => Promise<any>;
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

  // Configure Google Sign-In
  useEffect(() => {
    const configureGoogleSignIn = async () => {
      try {
        // Check if GoogleSignin is available
        if (!GoogleSignin) {
          console.log('🚫 Google Sign-In configuration skipped - module not available (Expo Go)');
          return;
        }

        // Check if running in Expo Go
        const isExpoGo = Constants.executionEnvironment === 'standalone' ? false : __DEV__;
        if (isExpoGo) {
          console.log('🚫 Google Sign-In configuration skipped - running in Expo Go');
          return;
        }

        // Configure Google Sign-In for development builds and production
        await GoogleSignin.configure({
          scopes: ['email', 'profile'],
          webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
          iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
          offlineAccess: true,
          hostedDomain: '', // Optional: restrict to specific domain
          forceCodeForRefreshToken: true,
        });

        console.log('✅ Google Sign-In configured successfully');
      } catch (error) {
        console.error('❌ Error configuring Google Sign-In:', error);
      }
    };

    configureGoogleSignIn();
  }, []);

  // Setup deep linking for OAuth callbacks
  useEffect(() => {
    const handleDeepLink = (event: { url: string }) => {
      console.log('🔗 Deep link received:', event.url);

      // Check if this is an OAuth callback
      if (event.url.includes('/oauth/callback') || event.url.includes('oauth')) {
        handleOAuthCallback(event.url);
      }
    };

    // Listen for deep links
    const subscription = Linking.addEventListener('url', handleDeepLink);

    // Handle initial URL if app was opened via deep link
    Linking.getInitialURL().then((url) => {
      if (url && (url.includes('/oauth/callback') || url.includes('oauth'))) {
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
      
      // Check environment variables first
      const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
      
      if (!supabaseUrl || !supabaseKey) {
        console.error('❌ AuthContext: Missing Supabase environment variables!', {
          url: !!supabaseUrl,
          key: !!supabaseKey
        });
        if (mounted) {
          setLoading(false);
        }
        return;
      }

      console.log('✅ AuthContext: Environment variables found, connecting to Supabase...');
      
      try {
        // Add timeout to Supabase session check
        const sessionPromise = supabase.auth.getSession();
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
            // Don't throw - continue with no session
          } else {
            console.log('✅ AuthContext: Got initial session:', !!initialSession);
            setSession(initialSession);
            setUser(initialSession?.user ?? null);
          }
          setLoading(false);
        }
      } catch (error) {
        console.error('❌ AuthContext: Auth initialization error:', error);
        if (mounted) {
          // Even on error, stop loading to prevent hanging
          console.log('🔄 AuthContext: Setting loading to false due to error');
          setLoading(false);
        }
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

  // Sign Out
  const signOut = async () => {
    try {
      setLoading(true);
      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error('Sign out error:', error);
        return { error };
      }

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

  // Google Sign In
  const signInWithGoogle = async () => {
    try {
      setLoading(true);

      // Check if GoogleSignin module is available
      if (!GoogleSignin) {
        console.log('🚫 Google Sign-In module not available');
        return {
          error: {
            message: 'Google Sign-In requires a development build. Please use email authentication in Expo Go, or create a development build with:\n\nnpx expo run:ios --device\nnpx expo run:android --device',
            name: 'GoogleSignInNotAvailable'
          } as AuthError
        };
      }

      // Check if running in Expo Go
      const isExpoGo = Constants.executionEnvironment === 'standalone' ? false : __DEV__;
      if (isExpoGo) {
        console.log('🚫 Google Sign-In not available in Expo Go');
        return {
          error: {
            message: 'Google Sign-In requires a development build. Please use email authentication in Expo Go, or build a custom development build to enable Google Sign-In.',
            name: 'ExpoGoLimitation'
          } as AuthError
        };
      }

      // Check if Google Play Services are available (Android only)
      if (Platform.OS === 'android') {
        try {
          await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        } catch (error: any) {
          console.error('❌ Google Play Services not available:', error);
          return {
            error: {
              message: 'Google Play Services is required for Google Sign-In. Please update Google Play Services.',
              name: 'PlayServicesNotAvailable'
            } as AuthError
          };
        }
      }

      // Ensure Google Sign-In is configured
      try {
        const isSignedIn = await GoogleSignin.isSignedIn();
        console.log('ℹ️ Google Sign-In status:', isSignedIn ? 'signed in' : 'not signed in');
      } catch (configError) {
        // If not configured, configure it
        console.log('ℹ️ Configuring Google Sign-In...');
        await GoogleSignin.configure({
          scopes: ['email', 'profile'],
          webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
          iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
          offlineAccess: true,
          forceCodeForRefreshToken: true,
        });
      }

      console.log('🔐 Starting Google Sign-In process...');

      // Sign out any existing Google session to ensure fresh sign-in
      try {
        await GoogleSignin.signOut();
      } catch (signOutError) {
        // Ignore sign-out errors (user might not be signed in)
        console.log('ℹ️ No existing Google session to sign out');
      }

      // Perform Google Sign-In
      const userInfo = await GoogleSignin.signIn();

      if (!userInfo.data?.idToken) {
        console.error('❌ No ID token received from Google');
        throw new Error('Authentication failed: No ID token received from Google');
      }

      console.log('✅ Google sign-in successful, authenticating with Supabase...');

      // Sign in with Supabase using Google ID token
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: userInfo.data.idToken,
        access_token: userInfo.data.serverAuthCode || undefined,
      });

      if (error) {
        console.error('❌ Supabase Google sign-in error:', error);

        // Provide more specific error messages based on the error type
        if (error.message.includes('Invalid login credentials')) {
          return {
            error: {
              message: 'Google account authentication failed. Please try again or use email sign-in.',
              name: 'InvalidGoogleCredentials'
            } as AuthError
          };
        }

        return { error };
      }

      if (!data.user) {
        console.error('❌ No user data received from Supabase');
        return {
          error: {
            message: 'Authentication failed: No user data received',
            name: 'NoUserData'
          } as AuthError
        };
      }

      console.log('✅ Google sign-in completed successfully for:', data.user.email);
      return {};

    } catch (error: any) {
      console.error('❌ Google sign-in error:', error);

      // Handle specific Google Sign-In errors (if statusCodes is available)
      if (statusCodes && error.code === statusCodes.SIGN_IN_CANCELLED) {
        return {
          error: {
            message: 'Sign-in was cancelled. Please try again.',
            name: 'SignInCancelled'
          } as AuthError
        };
      }

      if (statusCodes && error.code === statusCodes.IN_PROGRESS) {
        return {
          error: {
            message: 'Sign-in is already in progress. Please wait.',
            name: 'SignInInProgress'
          } as AuthError
        };
      }

      if (statusCodes && error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        return {
          error: {
            message: 'Google Play Services is not available. Please update Google Play Services and try again.',
            name: 'PlayServicesNotAvailable'
          } as AuthError
        };
      }

      // Network or other errors
      if (error.message?.includes('network') || error.message?.includes('Network')) {
        return {
          error: {
            message: 'Network error during Google sign-in. Please check your internet connection and try again.',
            name: 'NetworkError'
          } as AuthError
        };
      }

      // Generic error fallback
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

  // OAuth Sign In (New BFF Pattern)
  const signInWithOAuth = async (provider: OAuthProvider) => {
    try {
      setLoading(true);
      console.log(`🔐 Starting OAuth sign-in with ${provider} using BFF pattern`);

      const result = await OAuthService.signInWithOAuth(provider);

      if (result.error) {
        console.error(`❌ OAuth ${provider} sign-in error:`, result.error);
        return { error: result.error };
      }

      if (result.user && result.session) {
        console.log(`✅ OAuth ${provider} sign-in completed successfully`);
        // Update auth state
        setUser(result.user);
        setSession(result.session);

        // Store auth state for offline access
        await AsyncStorage.setItem('isAuthenticated', 'true');
        await AsyncStorage.setItem('oauth_provider', provider);
      }

      return {};
    } catch (error) {
      console.error(`❌ OAuth ${provider} sign-in error:`, error);
      return {
        error: {
          message: error instanceof Error ? error.message : `${provider} OAuth sign-in failed`,
          name: 'OAuthSignInError'
        } as AuthError
      };
    } finally {
      setLoading(false);
    }
  };

  // Handle OAuth Callback
  const handleOAuthCallback = async (url: string) => {
    try {
      setLoading(true);
      console.log('🔄 Handling OAuth callback URL:', url);

      const result = await OAuthService.handleOAuthCallback(url);

      if (result.error) {
        console.error('❌ OAuth callback error:', result.error);
        return { error: result.error };
      }

      if (result.user && result.session) {
        console.log('✅ OAuth callback handled successfully');

        // Update auth state
        setUser(result.user);
        setSession(result.session);

        // Store auth state for offline access
        await AsyncStorage.setItem('isAuthenticated', 'true');
      }

      return {};
    } catch (error) {
      console.error('❌ OAuth callback handling error:', error);
      return {
        error: {
          message: error instanceof Error ? error.message : 'OAuth callback failed',
          name: 'OAuthCallbackError'
        } as AuthError
      };
    } finally {
      setLoading(false);
    }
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
          const fileExtension = updates.avatar_url.split('.').pop() || 'jpg';
          const fileName = `avatar-${user.id}-${Date.now()}.${fileExtension}`;
          const fileUri = updates.avatar_url;

          console.log('📸 Avatar upload details:', { fileName, fileExtension, fileUri });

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
              contentType: `image/${fileExtension}`,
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

      // Update profile in database
      const { error } = await supabase
        .from('profiles')
        .update({
          ...finalUpdates,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (error) {
        console.error('Profile update error:', error);
        return { error: new Error(error.message) };
      }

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
      return await getUserProfile(user.id);
    } catch (error) {
      console.error('Get profile error:', error);
      return null;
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
    signOut,
    signInWithGoogle,
    signInWithOAuth,
    handleOAuthCallback,
    updateProfile,
    getProfile,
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