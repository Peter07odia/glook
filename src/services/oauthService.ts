import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { AuthError } from '@supabase/supabase-js';

export type OAuthProvider = 'google' | 'apple';
export type PlatformType = 'ios' | 'android' | 'web';

interface OAuthInitiateResponse {
  authUrl: string;
  state: string;
}

interface OAuthCallbackResponse {
  success: boolean;
  user: any;
  session: any;
  error?: string;
}

interface PKCEParams {
  codeVerifier: string;
  codeChallenge: string;
  state: string;
}

export class OAuthService {
  private static readonly BFF_BASE_URL = process.env.EXPO_PUBLIC_OAUTH_BFF_URL || 'https://your-project.supabase.co/functions/v1/oauth-bff';
  private static readonly APP_SCHEME = process.env.EXPO_PUBLIC_APP_SCHEME || 'colorsoflife';

  /**
   * Generate PKCE parameters for secure OAuth flow
   */
  private static async generatePKCEParams(): Promise<PKCEParams> {
    // Generate code verifier (43-128 characters, URL-safe)
    const codeVerifier = await this.generateCodeVerifier();

    // Generate code challenge (SHA256 hash of verifier, base64url encoded)
    const codeChallenge = await this.generateCodeChallenge(codeVerifier);

    // Generate secure state parameter for CSRF protection
    const state = await this.generateSecureState();

    return {
      codeVerifier,
      codeChallenge,
      state
    };
  }

  private static async generateCodeVerifier(): Promise<string> {
    const array = new Uint8Array(32);
    await Crypto.getRandomBytesAsync(32).then(bytes => {
      array.set(bytes);
    });
    return this.base64URLEncode(array);
  }

  private static async generateCodeChallenge(verifier: string): Promise<string> {
    const digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      verifier,
      { encoding: Crypto.CryptoEncoding.BASE64 }
    );
    // Convert to base64url format manually
    return digest.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  }

  private static async generateSecureState(): Promise<string> {
    const timestamp = Date.now().toString();
    const randomBytes = await Crypto.getRandomBytesAsync(16);
    const random = this.base64URLEncode(randomBytes);
    const platform = this.getCurrentPlatform();
    const deviceId = await this.getDeviceId();

    return `${timestamp}.${random}.${platform}.${deviceId}`;
  }

  private static base64URLEncode(buffer: Uint8Array): string {
    const base64 = btoa(String.fromCharCode.apply(null, Array.from(buffer)));
    return base64.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  }

  private static getCurrentPlatform(): PlatformType {
    if (Platform.OS === 'ios') return 'ios';
    if (Platform.OS === 'android') return 'android';
    return 'web';
  }

  private static async getDeviceId(): Promise<string> {
    try {
      let deviceId = await AsyncStorage.getItem('oauth_device_id');
      if (!deviceId) {
        const randomBytes = await Crypto.getRandomBytesAsync(16);
        deviceId = this.base64URLEncode(randomBytes);
        await AsyncStorage.setItem('oauth_device_id', deviceId);
      }
      return deviceId;
    } catch {
      return 'unknown';
    }
  }

  /**
   * Initiate OAuth flow with specified provider
   */
  static async initiateOAuthFlow(provider: OAuthProvider): Promise<{ authUrl: string; error?: AuthError }> {
    try {
      console.log(`🔐 Initiating OAuth flow for provider: ${provider}`);

      // Generate PKCE parameters
      const pkceParams = await this.generatePKCEParams();

      // Store PKCE parameters for later use in callback
      await AsyncStorage.setItem('oauth_code_verifier', pkceParams.codeVerifier);
      await AsyncStorage.setItem('oauth_state', pkceParams.state);
      await AsyncStorage.setItem('oauth_provider', provider);

      // Call BFF to initiate OAuth flow
      const response = await fetch(`${this.BFF_BASE_URL}/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`
        },
        body: JSON.stringify({
          provider,
          platform: this.getCurrentPlatform(),
          deviceId: await this.getDeviceId()
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to initiate OAuth flow');
      }

      const data: OAuthInitiateResponse = await response.json();

      console.log('✅ OAuth flow initiated successfully');
      return { authUrl: data.authUrl };

    } catch (error) {
      console.error('❌ OAuth initiation error:', error);
      return {
        authUrl: '',
        error: {
          message: error instanceof Error ? error.message : 'OAuth initiation failed',
          name: 'OAuthInitiationError'
        } as AuthError
      };
    }
  }

  /**
   * Handle OAuth callback with authorization code
   */
  static async handleOAuthCallback(url: string): Promise<{ user?: any; session?: any; error?: AuthError }> {
    try {
      console.log('🔄 Handling OAuth callback:', url);

      // Parse callback URL
      const parsedUrl = Linking.parse(url);
      const { code, state, error: oauthError } = parsedUrl.queryParams as any;

      if (oauthError) {
        throw new Error(`OAuth provider error: ${oauthError}`);
      }

      if (!code || !state) {
        throw new Error('Missing authorization code or state parameter');
      }

      // Retrieve stored OAuth parameters
      const storedState = await AsyncStorage.getItem('oauth_state');
      const storedCodeVerifier = await AsyncStorage.getItem('oauth_code_verifier');
      const storedProvider = await AsyncStorage.getItem('oauth_provider') as OAuthProvider;

      if (!storedState || !storedCodeVerifier || !storedProvider) {
        throw new Error('Missing stored OAuth parameters');
      }

      // Validate state parameter (CSRF protection)
      if (state !== storedState) {
        throw new Error('Invalid state parameter - potential CSRF attack');
      }

      // Exchange authorization code for tokens via BFF
      const response = await fetch(`${this.BFF_BASE_URL}/callback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`
        },
        body: JSON.stringify({
          code,
          state,
          codeVerifier: storedCodeVerifier,
          provider: storedProvider,
          platform: this.getCurrentPlatform()
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Token exchange failed');
      }

      const data: OAuthCallbackResponse = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'OAuth callback failed');
      }

      // Clean up stored OAuth parameters
      await AsyncStorage.multiRemove([
        'oauth_code_verifier',
        'oauth_state',
        'oauth_provider'
      ]);

      console.log('✅ OAuth callback handled successfully');
      return {
        user: data.user,
        session: data.session
      };

    } catch (error) {
      console.error('❌ OAuth callback error:', error);

      // Clean up on error
      await AsyncStorage.multiRemove([
        'oauth_code_verifier',
        'oauth_state',
        'oauth_provider'
      ]);

      return {
        error: {
          message: error instanceof Error ? error.message : 'OAuth callback failed',
          name: 'OAuthCallbackError'
        } as AuthError
      };
    }
  }

  /**
   * Open OAuth URL in browser (platform-specific)
   */
  static async openOAuthUrl(authUrl: string): Promise<{ error?: AuthError }> {
    try {
      const platform = this.getCurrentPlatform();

      if (platform === 'web') {
        // For web, redirect directly
        window.location.href = authUrl;
        return {};
      } else {
        // For mobile, use WebBrowser
        const result = await WebBrowser.openAuthSessionAsync(
          authUrl,
          `${this.APP_SCHEME}://oauth/callback`
        );

        if (result.type === 'success' && result.url) {
          // Handle the callback URL
          return await this.handleOAuthCallback(result.url);
        } else if (result.type === 'cancel') {
          return {
            error: {
              message: 'User cancelled OAuth flow',
              name: 'OAuthCancelled'
            } as AuthError
          };
        } else {
          return {
            error: {
              message: 'OAuth flow failed',
              name: 'OAuthFailed'
            } as AuthError
          };
        }
      }
    } catch (error) {
      console.error('❌ Error opening OAuth URL:', error);
      return {
        error: {
          message: error instanceof Error ? error.message : 'Failed to open OAuth URL',
          name: 'OAuthUrlError'
        } as AuthError
      };
    }
  }

  /**
   * Complete OAuth flow (initiate + open browser)
   */
  static async signInWithOAuth(provider: OAuthProvider): Promise<{ user?: any; session?: any; error?: AuthError }> {
    try {
      console.log(`🚀 Starting OAuth sign-in with ${provider}`);

      // Step 1: Initiate OAuth flow
      const { authUrl, error: initiateError } = await this.initiateOAuthFlow(provider);

      if (initiateError) {
        return { error: initiateError };
      }

      // Step 2: Open OAuth URL in browser
      const result = await this.openOAuthUrl(authUrl);

      return result;

    } catch (error) {
      console.error(`❌ OAuth sign-in error for ${provider}:`, error);
      return {
        error: {
          message: error instanceof Error ? error.message : `${provider} OAuth sign-in failed`,
          name: 'OAuthSignInError'
        } as AuthError
      };
    }
  }

  /**
   * Clean up any stored OAuth data
   */
  static async clearOAuthData(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([
        'oauth_code_verifier',
        'oauth_state',
        'oauth_provider',
        'oauth_device_id'
      ]);
      console.log('🧹 OAuth data cleared');
    } catch (error) {
      console.error('❌ Error clearing OAuth data:', error);
    }
  }
}