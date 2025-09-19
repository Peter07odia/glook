import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Image,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Mail, Lock, User, Eye, EyeOff } from 'lucide-react-native';
import { SvgXml } from 'react-native-svg';
import Constants from 'expo-constants';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../constants/colors';
import { supabase } from '../../lib/supabase';
import { OAuthProvider } from '../../services/oauthService';

type AuthMode = 'signin' | 'signup';

interface AuthScreenProps {
  onSkip?: () => void;
}

// OAuth Provider Logos
const GoogleLogoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="24px" height="24px">
  <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"/>
  <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"/>
  <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"/>
  <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"/>
</svg>`;

const AppleLogoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20px" height="20px">
  <path fill="#000000" d="M18.71,19.5C17.88,20.74 17,21.95 15.66,21.97C14.32,22 13.89,21.18 12.37,21.18C10.84,21.18 10.37,21.95 9.1,22C7.79,22.05 6.8,20.68 5.96,19.47C4.25,17 2.94,12.45 4.7,9.39C5.57,7.87 7.13,6.91 8.82,6.88C10.1,6.86 11.32,7.75 12.11,7.75C12.89,7.75 14.37,6.68 15.92,6.84C16.57,6.87 18.39,7.1 19.56,8.82C19.47,8.88 17.39,10.1 17.41,12.63C17.44,15.65 20.06,16.66 20.09,16.67C20.06,16.74 19.67,18.11 18.71,19.5M13,3.5C13.73,2.67 14.94,2.04 15.94,2C16.07,3.17 15.6,4.35 14.9,5.19C14.21,6.04 13.07,6.7 11.95,6.61C11.8,5.46 12.36,4.26 13,3.5Z"/>
</svg>`;

const AuthScreen: React.FC<AuthScreenProps> = ({ onSkip }) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [isGoogleSignInAvailable, setIsGoogleSignInAvailable] = useState(false);
  const [isOAuthAvailable, setIsOAuthAvailable] = useState(true); // New OAuth BFF is always available

  const { signIn, signUp, signInWithGoogle, signInWithOAuth } = useAuth();

  // Check if Google Sign-In is available (not in Expo Go)
  useEffect(() => {
    const checkGoogleSignInAvailability = () => {
      try {
        // Check if running in Expo Go
        const isExpoGo = Constants.executionEnvironment === 'standalone' ? false : __DEV__;

        if (isExpoGo) {
          console.log('🚫 Google Sign-In not available - running in Expo Go');
          setIsGoogleSignInAvailable(false);
          return;
        }

        // Check if Google Sign-In module is available
        try {
          require('@react-native-google-signin/google-signin');
          setIsGoogleSignInAvailable(true);
          console.log('✅ Google Sign-In available');
        } catch (error) {
          console.log('🚫 Google Sign-In module not available');
          setIsGoogleSignInAvailable(false);
        }
      } catch (error) {
        console.log('🚫 Error checking Google Sign-In availability:', error);
        setIsGoogleSignInAvailable(false);
      }
    };

    checkGoogleSignInAvailability();
  }, []);

  const handleEmailAuth = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    if (mode === 'signup' && !fullName) {
      Alert.alert('Error', 'Please enter your full name');
      return;
    }

    setLoading(true);

    try {
      const result = mode === 'signin'
        ? await signIn(email, password)
        : await signUp(email, password, fullName);

      if (result.error) {
        Alert.alert('Error', result.error.message);
      } else {
        if (mode === 'signup') {
          Alert.alert(
            'Check your email',
            'We sent you a confirmation link to complete your registration.'
          );
        }
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setLoading(true);
    try {
      const result = await signInWithGoogle();
      if (result.error) {
        Alert.alert('Error', result.error.message);
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to sign in with Google');
    } finally {
      setLoading(false);
    }
  };

  // New OAuth BFF Handler
  const handleOAuthProvider = async (provider: OAuthProvider) => {
    setLoading(true);
    try {
      console.log(`🚀 Starting OAuth ${provider} authentication`);
      const result = await signInWithOAuth(provider);

      if (result.error) {
        console.error(`❌ OAuth ${provider} error:`, result.error);
        Alert.alert(
          'Authentication Error',
          result.error.message || `Failed to sign in with ${provider}`
        );
      } else {
        console.log(`✅ OAuth ${provider} authentication successful`);
      }
    } catch (error: any) {
      console.error(`❌ OAuth ${provider} exception:`, error);
      Alert.alert(
        'Authentication Error',
        error.message || `Failed to sign in with ${provider}`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      Alert.alert('Error', 'Please enter your email address first');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: 'colorsoflife://reset-password',
      });

      if (error) {
        Alert.alert('Error', error.message);
      } else {
        Alert.alert(
          'Check your email',
          'We sent you a password reset link. Please check your email and follow the instructions to reset your password.',
          [{ text: 'OK', onPress: () => setShowForgotPassword(false) }]
        );
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to send password reset email');
    } finally {
      setLoading(false);
    }
  };


  const handleSkip = () => {
    if (onSkip) {
      onSkip();
    }
  };

  const toggleMode = () => {
    setMode(mode === 'signin' ? 'signup' : 'signin');
    setEmail('');
    setPassword('');
    setFullName('');
  };

  return (
    <SafeAreaView style={styles.container}>

      {/* Skip Button */}
      {onSkip && (
        <View style={styles.skipContainer}>
          <TouchableOpacity style={styles.skipButton} onPress={handleSkip}>
            <Text style={styles.skipButtonText}>Skip</Text>
          </TouchableOpacity>
        </View>
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoid}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={styles.contentWrapper}>
            <View style={styles.contentContainer}>
              {/* Header */}
              <View style={styles.header}>
                <View style={styles.logoContainer}>
                  <Image
                    source={require('../../../assets/icon.png')}
                    style={styles.logo}
                    resizeMode="contain"
                  />
                </View>
                <Text style={styles.title}>
                  {mode === 'signin' ? 'Welcome Back' : 'Create Account'}
                </Text>
                <Text style={styles.subtitle}>
                  {mode === 'signin'
                    ? 'Please enter your details to sign in'
                    : 'Please enter your details to create an account'}
                </Text>
              </View>

              {/* Auth Form */}
              <BlurView intensity={10} style={styles.formContainer}>
                <View style={styles.form}>

                  {/* Full Name Input (Signup only) */}
                  {mode === 'signup' && (
                    <View style={styles.inputContainer}>
                      <User size={20} color={colors.textSecondary} style={styles.inputIcon} />
                      <TextInput
                        style={styles.input}
                        placeholder="Full Name"
                        placeholderTextColor={colors.textSecondary}
                        value={fullName}
                        onChangeText={setFullName}
                        autoCapitalize="words"
                        textContentType="name"
                        returnKeyType="next"
                      />
                    </View>
                  )}

                  {/* Email Input */}
                  <View style={styles.inputContainer}>
                    <Mail size={20} color={colors.textSecondary} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="Email"
                      placeholderTextColor={colors.textSecondary}
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      textContentType="emailAddress"
                      returnKeyType="next"
                    />
                  </View>

                  {/* Password Input */}
                  <View style={styles.inputContainer}>
                    <Lock size={20} color={colors.textSecondary} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="Password"
                      placeholderTextColor={colors.textSecondary}
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!showPassword}
                      textContentType={mode === 'signin' ? 'password' : 'newPassword'}
                      returnKeyType="done"
                      onSubmitEditing={handleEmailAuth}
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword(!showPassword)}
                      style={styles.eyeIcon}
                    >
                      {showPassword ? (
                        <EyeOff size={20} color={colors.textSecondary} />
                      ) : (
                        <Eye size={20} color={colors.textSecondary} />
                      )}
                    </TouchableOpacity>
                  </View>

                  {/* Forgot Password Link - Only show in signin mode */}
                  {mode === 'signin' && (
                    <TouchableOpacity
                      style={styles.forgotPasswordContainer}
                      onPress={handleForgotPassword}
                      disabled={loading}
                    >
                      <Text style={styles.forgotPasswordText}>
                        Forgot Password?
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Submit Button */}
                  <TouchableOpacity
                    style={[styles.submitButton, loading && styles.submitButtonDisabled]}
                    onPress={handleEmailAuth}
                    disabled={loading}
                  >
                    {loading ? (
                      <ActivityIndicator color="white" />
                    ) : (
                      <Text style={styles.submitButtonText}>
                        {mode === 'signin' ? 'Sign In' : 'Create Account'}
                      </Text>
                    )}
                  </TouchableOpacity>

                  {/* OAuth Divider */}
                  <View style={styles.divider}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerText}>or</Text>
                    <View style={styles.dividerLine} />
                  </View>

                  {/* OAuth Buttons - New BFF Pattern */}
                  {isOAuthAvailable && (
                    <View style={styles.socialButtons}>
                      {/* Google OAuth BFF */}
                      <TouchableOpacity
                        style={[styles.socialButton, styles.googleButton]}
                        onPress={() => handleOAuthProvider('google')}
                        disabled={loading}
                      >
                        <View style={styles.socialButtonIcon}>
                          <SvgXml xml={GoogleLogoSvg} width="24" height="24" />
                        </View>
                        <Text style={[styles.socialButtonText, styles.googleText]}>
                          Continue with Google
                        </Text>
                      </TouchableOpacity>

                      {/* Apple OAuth BFF - iOS only */}
                      {Platform.OS === 'ios' && (
                        <TouchableOpacity
                          style={[styles.socialButton, styles.appleButton]}
                          onPress={() => handleOAuthProvider('apple')}
                          disabled={loading}
                        >
                          <View style={styles.socialButtonIcon}>
                            <SvgXml xml={AppleLogoSvg} width="20" height="20" />
                          </View>
                          <Text style={[styles.socialButtonText, styles.appleText]}>
                            Continue with Apple
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}

                  {/* Legacy Google Sign-In - Fallback for development builds */}
                  {!isOAuthAvailable && isGoogleSignInAvailable && (
                    <View style={styles.socialButtons}>
                      <TouchableOpacity
                        style={[styles.socialButton, styles.googleButton]}
                        onPress={handleGoogleAuth}
                        disabled={loading}
                      >
                        <View style={styles.socialButtonIcon}>
                          <SvgXml xml={GoogleLogoSvg} width="24" height="24" />
                        </View>
                        <Text style={[styles.socialButtonText, styles.googleText]}>
                          Continue with Google (Legacy)
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}


                  {/* Mode Toggle */}
                  <View style={styles.modeToggle}>
                    <Text style={styles.modeToggleText}>
                      {mode === 'signin'
                        ? "Don't have an account? "
                        : 'Already have an account? '}
                    </Text>
                    <TouchableOpacity onPress={toggleMode}>
                      <Text style={styles.modeToggleLink}>
                        {mode === 'signin' ? 'Sign Up' : 'Sign In'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Privacy Policy Agreement */}
                  <View style={styles.privacyContainer}>
                    <Text style={styles.privacyText}>
                      By continuing, you agree to our{' '}
                      <Text style={styles.privacyLink}>Terms of Service</Text>
                      {' '}and{' '}
                      <Text style={styles.privacyLink}>Privacy Policy</Text>.
                    </Text>
                  </View>
                </View>
              </BlurView>
            </View>

          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  skipContainer: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
  },
  skipButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  skipButtonText: {
    fontSize: 16,
    color: colors.text.primary,
    fontWeight: '600',
  },
  keyboardAvoid: {
    flex: 1,
  },
  contentWrapper: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    paddingBottom: 80,
  },
  contentContainer: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 20,
  },
  logoContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.background.off,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 2,
    borderColor: colors.border.light,
  },
  logo: {
    width: '85%',
    height: '85%',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text.primary,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 8,
  },
  formContainer: {
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 10,
    maxWidth: 400,
    alignSelf: 'center',
    width: '100%',
  },
  form: {
    padding: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.off,
    borderRadius: 12,
    marginBottom: 12,
    paddingHorizontal: 16,
    height: 50,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.text.primary,
  },
  eyeIcon: {
    padding: 4,
  },
  forgotPasswordContainer: {
    alignItems: 'flex-end',
    marginBottom: 8,
    marginTop: 4,
  },
  forgotPasswordText: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: '500',
  },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.textSecondary,
    opacity: 0.3,
  },
  dividerText: {
    marginHorizontal: 16,
    fontSize: 14,
    color: colors.textSecondary,
  },
  socialButtons: {
    gap: 10,
  },
  socialButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    height: 50,
    borderWidth: 1,
    marginBottom: 12,
  },
  socialButtonIcon: {
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  socialButtonText: {
    fontSize: 15,
    fontWeight: '500',
  },
  // Google Button Styles
  googleButton: {
    backgroundColor: 'white',
    borderColor: '#dadce0',
  },
  googleText: {
    color: '#3c4043',
  },
  // Apple Button Styles
  appleButton: {
    backgroundColor: '#000000',
    borderColor: '#000000',
  },
  appleText: {
    color: '#ffffff',
  },
  // Legacy Google Logo (for backwards compatibility)
  googleLogo: {
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  expoGoBanner: {
    backgroundColor: '#E3F2FD',
    borderRadius: 12,
    padding: 16,
    marginVertical: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#2196F3',
  },
  expoGoText: {
    fontSize: 13,
    color: '#1565C0',
    lineHeight: 18,
    marginBottom: 8,
  },
  expoGoCode: {
    fontSize: 12,
    color: '#0D47A1',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    backgroundColor: '#F5F5F5',
    padding: 8,
    borderRadius: 6,
  },
  modeToggle: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
  },
  modeToggleText: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  modeToggleLink: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  privacyContainer: {
    marginTop: 16,
    paddingHorizontal: 20,
  },
  privacyText: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  privacyLink: {
    color: colors.primary,
    fontWeight: '500',
  },
});

export default AuthScreen;