import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { AuthError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import Constants from 'expo-constants';

export type OAuthProvider = 'google' | 'apple';

// Lazy load Apple Authentication to avoid crashes on Android
let AppleAuthentication: any = null;
let isAppleAuthenticationAvailable = false;

// Try to load Apple Authentication module (iOS only)
if (Platform.OS === 'ios') {
  try {
    AppleAuthentication = require('expo-apple-authentication');
    isAppleAuthenticationAvailable = true;
    console.log('✅ Apple Authentication module loaded successfully');
  } catch (error) {
    console.log('⚠️ Apple Authentication not available (Android or module not linked)');
    isAppleAuthenticationAvailable = false;
  }
}

interface OAuthResult {
  user?: any;
  session?: any;
  error?: AuthError;
}

// Lazy load Google Sign-In to avoid crashes in Expo Go
let GoogleSignin: any = null;
let statusCodes: any = null;
let isGoogleSignInAvailable = false;

// Try to load Google Sign-In module
try {
  const googleSignInModule = require('@react-native-google-signin/google-signin');
  GoogleSignin = googleSignInModule.GoogleSignin;
  statusCodes = googleSignInModule.statusCodes;
  isGoogleSignInAvailable = true;
  console.log('✅ Native Google Sign-In module loaded successfully');
} catch (error) {
  console.log('⚠️ Native Google Sign-In not available (running in Expo Go or module not linked)');
  isGoogleSignInAvailable = false;
}

/**
 * OAuth Service - Uses native Google Sign-In with Supabase signInWithIdToken
 *
 * IMPORTANT: This requires a development build or standalone app.
 * It will NOT work in Expo Go.
 *
 * To use Google Sign-In:
 * 1. Create a development build: npx expo run:ios --device
 * 2. Or use EAS Build: eas build --profile development --platform ios
 *
 * Reference: https://supabase.com/docs/guides/auth/social-login/auth-google
 */
export class OAuthService {
  private static isGoogleSignInConfigured = false;

  /**
   * Check if native Google Sign-In is available
   */
  static isNativeGoogleSignInAvailable(): boolean {
    return isGoogleSignInAvailable;
  }

  /**
   * Check if running in Expo Go
   */
  static isExpoGo(): boolean {
    return Constants.executionEnvironment === 'storeClient';
  }

  /**
   * Configure Google Sign-In
   * Must be called before any sign-in attempts
   */
  static async configureGoogleSignIn(): Promise<boolean> {
    if (this.isGoogleSignInConfigured) {
      return true;
    }

    // Check if native module is available
    if (!isGoogleSignInAvailable || !GoogleSignin) {
      console.error('❌ Native Google Sign-In module not available');
      console.error('💡 You need to create a development build to use Google Sign-In');
      console.error('💡 Run: npx expo run:ios --device OR npx expo run:android --device');
      return false;
    }

    try {
      console.log('🔐 Configuring Google Sign-In...');

      // Get the web client ID (used by Supabase)
      const webClientId =
        process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
        process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;

      // Get platform-specific client IDs
      const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
      const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;

      if (!webClientId) {
        console.error('❌ Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID or EXPO_PUBLIC_GOOGLE_CLIENT_ID');
        return false;
      }

      // Platform-specific configuration
      const config: any = {
        webClientId, // Required for Supabase
        scopes: ['openid', 'email', 'profile'], // Standard OAuth scopes
        offlineAccess: false, // We don't need refresh tokens
      };

      // Add platform-specific client IDs if available
      if (Platform.OS === 'ios' && iosClientId) {
        config.iosClientId = iosClientId;
      } else if (Platform.OS === 'android' && androidClientId) {
        // For Android, we may need the web client ID only
        // Uncomment if you have server auth code flow issues:
        // config.androidClientId = androidClientId;
      }

      console.log('✅ Google Sign-In configuration:', {
        platform: Platform.OS,
        hasWebClientId: !!webClientId,
        hasIOSClientId: !!iosClientId,
        hasAndroidClientId: !!androidClientId,
      });

      await GoogleSignin.configure(config);

      this.isGoogleSignInConfigured = true;
      console.log('✅ Google Sign-In configured successfully');
      return true;
    } catch (error) {
      console.error('❌ Failed to configure Google Sign-In:', error);
      return false;
    }
  }

  /**
   * Sign in with Google using native Google Sign-In + Supabase signInWithIdToken
   * This method works on both iOS and Android physical devices and dev builds
   */
  static async signInWithGoogle(): Promise<OAuthResult> {
    try {
      console.log('🔐 Starting Google Sign-In with native flow...');

      // Check if native module is available
      if (!isGoogleSignInAvailable || !GoogleSignin) {
        const errorMessage = this.isExpoGo()
          ? 'Google Sign-In requires a development build.\n\nExpo Go does not support native modules.\n\nPlease create a development build:\n• iOS: npx expo run:ios --device\n• Android: npx expo run:android --device\n\nOr use email sign-in for now.'
          : 'Google Sign-In module not available. Please rebuild your app.';

        return {
          error: {
            message: errorMessage,
            name: 'GoogleSignInNotAvailable'
          } as AuthError
        };
      }

      // Ensure Google Sign-In is configured
      const configured = await this.configureGoogleSignIn();
      if (!configured) {
        return {
          error: {
            message: 'Google Sign-In is not properly configured. Please check your environment variables.',
            name: 'GoogleSignInConfigError'
          } as AuthError
        };
      }

      // Check if device supports Google Play Services (Android)
      if (Platform.OS === 'android') {
        const hasPlayServices = await GoogleSignin.hasPlayServices();
        if (!hasPlayServices) {
          return {
            error: {
              message: 'Google Play Services is not available on this device.',
              name: 'PlayServicesNotAvailable'
            } as AuthError
          };
        }
      }

      // Sign out first to force account selection
      const currentUser = await GoogleSignin.getCurrentUser();
      if (currentUser) {
        console.log('🔄 Signing out previous Google user...');
        await GoogleSignin.signOut();
      }

      // Perform Google Sign-In
      console.log('🚀 Opening Google Sign-In dialog...');
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const userInfo = await GoogleSignin.signIn();

      console.log('✅ Google Sign-In successful:', {
        email: userInfo.data?.user?.email,
        hasIdToken: !!userInfo.data?.idToken,
      });

      // Extract the ID token
      const idToken = userInfo.data?.idToken;
      if (!idToken) {
        console.error('❌ No ID token received from Google Sign-In');
        return {
          error: {
            message: 'Failed to get authentication token from Google.',
            name: 'NoIdToken'
          } as AuthError
        };
      }

      console.log('🔐 Signing in to Supabase with Google ID token...');

      // Sign in to Supabase using the ID token.
      // No nonce is passed here: the native Google Sign-In SDK issues the ID
      // token before we could hand Google a nonce, so there is no provider-side
      // hashed nonce to validate against. Passing a nonce Supabase never
      // received from the provider causes nonce-mismatch rejections. nonce is
      // optional for this flow, so we omit it. (Apple's flow below is different:
      // Apple embeds the hashed nonce we give it, so that one keeps its nonce.)
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });

      if (error) {
        console.error('❌ Supabase signInWithIdToken error:', error);
        return { error };
      }

      if (!data.session) {
        console.error('❌ No session created after Google Sign-In');
        return {
          error: {
            message: 'Failed to create session after Google Sign-In',
            name: 'NoSessionCreated'
          } as AuthError
        };
      }

      console.log('✅ Supabase authentication successful:', {
        userId: data.user?.id,
        email: data.user?.email,
      });

      return {
        user: data.user,
        session: data.session
      };

    } catch (error: any) {
      console.error('❌ Google Sign-In error:', error);

      // Handle specific Google Sign-In error codes
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
        return {
          error: {
            message: 'Google Sign-In was cancelled',
            name: 'SignInCancelled'
          } as AuthError
        };
      }

      if (error.code === statusCodes.IN_PROGRESS) {
        return {
          error: {
            message: 'Google Sign-In is already in progress',
            name: 'SignInInProgress'
          } as AuthError
        };
      }

      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        return {
          error: {
            message: 'Google Play Services is not available or outdated',
            name: 'PlayServicesNotAvailable'
          } as AuthError
        };
      }

      return {
        error: {
          message: error.message || 'Google Sign-In failed',
          name: error.name || 'GoogleSignInError'
        } as AuthError
      };
    }
  }

  /**
   * Sign in with Apple using native Apple Authentication + Supabase signInWithIdToken
   * This method works on iOS 13+ only
   */
  static async signInWithApple(): Promise<OAuthResult> {
    try {
      console.log('🍎 Starting Apple Sign-In with native flow...');

      // Check if Apple Authentication is available (iOS only)
      if (!isAppleAuthenticationAvailable || !AppleAuthentication) {
        const errorMessage = Platform.OS === 'android'
          ? 'Apple Sign-In is only available on iOS devices.'
          : 'Apple Sign-In requires iOS 13 or later.\n\nPlease use email sign-in or update your iOS version.';

        return {
          error: {
            message: errorMessage,
            name: 'AppleAuthenticationNotAvailable'
          } as AuthError
        };
      }

      // Check if Apple Authentication is available on this device
      const isAvailable = await AppleAuthentication.isAvailableAsync();
      if (!isAvailable) {
        return {
          error: {
            message: 'Apple Sign-In is not available on this device. Please use email sign-in.',
            name: 'AppleAuthenticationNotSupported'
          } as AuthError
        };
      }

      // Generate a cryptographically secure nonce for Apple OAuth flow
      // Apple will embed the hashed nonce in the identity token for validation
      const rawNonce = await Crypto.getRandomBytesAsync(16)
        .then(bytes => Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(''));

      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce
      );

      console.log('🔐 Apple Sign-In nonce generated:', {
        rawNonceLength: rawNonce.length,
        hashedNonceLength: hashedNonce.length,
        rawNoncePreview: rawNonce.substring(0, 8) + '...',
      });

      console.log('🚀 Opening Apple Sign-In dialog...');

      // Perform Apple Sign-In with the hashed nonce
      // Apple will embed this hashed nonce in the identity token
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce, // Apple expects the hashed nonce
      });

      console.log('✅ Apple Sign-In successful:', {
        user: credential.user,
        hasIdentityToken: !!credential.identityToken,
      });

      // Extract the identity token
      const identityToken = credential.identityToken;
      if (!identityToken) {
        console.error('❌ No identity token received from Apple Sign-In');
        return {
          error: {
            message: 'Failed to get authentication token from Apple.',
            name: 'NoIdentityToken'
          } as AuthError
        };
      }

      console.log('🔐 Signing in to Supabase with Apple identity token...');

      // Sign in to Supabase using the identity token and RAW nonce
      // Supabase will hash the raw nonce and compare it with the hashed nonce in the token
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: identityToken,
        nonce: rawNonce, // ✅ FIX: Pass raw nonce, not hashed nonce
      });

      if (error) {
        console.error('❌ Supabase signInWithIdToken error:', {
          errorMessage: error.message,
          errorName: error.name,
          errorStatus: error.status,
          nonceType: 'raw', // Confirming we're using raw nonce
        });
        return { error };
      }

      if (!data.session) {
        console.error('❌ No session created after Apple Sign-In');
        return {
          error: {
            message: 'Failed to create session after Apple Sign-In',
            name: 'NoSessionCreated'
          } as AuthError
        };
      }

      console.log('✅ Supabase authentication successful:', {
        userId: data.user?.id,
        email: data.user?.email,
      });

      return {
        user: data.user,
        session: data.session
      };

    } catch (error: any) {
      console.error('❌ Apple Sign-In error:', error);

      // Handle user cancellation
      if (error.code === 'ERR_CANCELED' || error.code === 'ERR_REQUEST_CANCELED') {
        return {
          error: {
            message: 'Apple Sign-In was cancelled',
            name: 'SignInCancelled'
          } as AuthError
        };
      }

      // Handle unknown error
      return {
        error: {
          message: error.message || 'Apple Sign-In failed',
          name: error.name || 'AppleSignInError'
        } as AuthError
      };
    }
  }

  /**
   * Sign out from Google and Supabase
   */
  static async signOut(): Promise<{ error?: AuthError }> {
    try {
      console.log('🔓 Signing out of Google and Supabase...');

      // Sign out from Supabase
      const { error: supabaseError } = await supabase.auth.signOut();
      if (supabaseError) {
        console.error('❌ Supabase sign out error:', supabaseError);
        return { error: supabaseError };
      }

      // Sign out from Google if configured
      if (this.isGoogleSignInConfigured) {
        try {
          const isSignedIn = await GoogleSignin.isSignedIn();
          if (isSignedIn) {
            await GoogleSignin.signOut();
            console.log('✅ Signed out from Google');
          }
        } catch (googleError) {
          console.error('⚠️ Google sign out error (non-fatal):', googleError);
          // Don't return error for Google sign-out failures
        }
      }

      console.log('✅ Sign out successful');
      return {};
    } catch (error: any) {
      console.error('❌ Sign out error:', error);
      return {
        error: {
          message: error.message || 'Sign out failed',
          name: 'SignOutError'
        } as AuthError
      };
    }
  }

  /**
   * Check if user is currently signed in to Google
   */
  static async isSignedIn(): Promise<boolean> {
    try {
      if (!this.isGoogleSignInConfigured) {
        return false;
      }
      return await GoogleSignin.isSignedIn();
    } catch (error) {
      console.error('Error checking Google sign-in status:', error);
      return false;
    }
  }

  /**
   * Get current Google user info
   */
  static async getCurrentUser() {
    try {
      if (!this.isGoogleSignInConfigured) {
        await this.configureGoogleSignIn();
      }
      return await GoogleSignin.getCurrentUser();
    } catch (error) {
      console.error('Error getting current Google user:', error);
      return null;
    }
  }

  /**
   * Silently sign in if user was previously signed in
   * Useful for automatic re-authentication
   */
  static async signInSilently(): Promise<OAuthResult> {
    try {
      console.log('🔄 Attempting silent Google Sign-In...');

      const configured = await this.configureGoogleSignIn();
      if (!configured) {
        return {
          error: {
            message: 'Google Sign-In not configured',
            name: 'NotConfigured'
          } as AuthError
        };
      }

      const userInfo = await GoogleSignin.signInSilently();
      const idToken = userInfo.data?.idToken;

      if (!idToken) {
        return {
          error: {
            message: 'No ID token from silent sign-in',
            name: 'NoIdToken'
          } as AuthError
        };
      }

      const rawNonce = Math.random().toString(36).substring(2, 10);
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce
      );

      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
        nonce: hashedNonce,
      });

      if (error) {
        return { error };
      }

      console.log('✅ Silent sign-in successful');
      return {
        user: data.user,
        session: data.session
      };

    } catch (error: any) {
      console.log('⚠️ Silent sign-in failed (expected if user not previously signed in)');
      return {
        error: {
          message: 'Silent sign-in failed',
          name: 'SilentSignInFailed'
        } as AuthError
      };
    }
  }
}
