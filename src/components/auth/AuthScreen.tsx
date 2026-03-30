import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Mail, Lock, User, Eye, EyeOff } from 'lucide-react-native';
import { SvgXml } from 'react-native-svg';
import Constants from 'expo-constants';

import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { useEntryTheme } from '../../contexts/EntryThemeContext';

type AuthMode = 'signin' | 'signup';

const GoogleLogoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="24px" height="24px">
  <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"/>
  <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"/>
  <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"/>
  <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"/>
</svg>`;

const AuthScreen: React.FC = () => {
  const { brand, palette, fonts } = useEntryTheme();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isGoogleSignInAvailable, setIsGoogleSignInAvailable] = useState(false);
  const [isOAuthAvailable, setIsOAuthAvailable] = useState(true);

  const { signIn, signUp, signInWithGoogle, signInWithApple } = useAuth();

  useEffect(() => {
    const checkGoogleSignInAvailability = () => {
      try {
        const isExpoGo = Constants.executionEnvironment === 'storeClient';

        if (isExpoGo) {
          setIsGoogleSignInAvailable(false);
          setIsOAuthAvailable(false);
          return;
        }

        try {
          const googleSignInModule = require('@react-native-google-signin/google-signin');
          const available = Boolean(googleSignInModule?.GoogleSignin);
          setIsGoogleSignInAvailable(available);
          setIsOAuthAvailable(available);
        } catch (error) {
          console.log('⚠️ Native Google Sign-In not available:', error);
          setIsGoogleSignInAvailable(false);
          setIsOAuthAvailable(false);
        }
      } catch (error) {
        console.log('⚠️ Error checking Google Sign-In availability:', error);
        setIsGoogleSignInAvailable(false);
        setIsOAuthAvailable(false);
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
      const result =
        mode === 'signin' ? await signIn(email, password) : await signUp(email, password, fullName);

      if (result.error) {
        Alert.alert('Error', result.error.message);
      } else if (mode === 'signup') {
        Alert.alert(
          'Check your email',
          'We sent you a confirmation link to complete your registration.'
        );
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

  const handleAppleSignIn = async () => {
    setLoading(true);
    try {
      const result = await signInWithApple();
      if (result.error) {
        Alert.alert('Sign In Failed', result.error.message || 'Failed to sign in with Apple');
      }
    } catch (error: any) {
      Alert.alert('Sign In Failed', error.message || 'An unexpected error occurred');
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
          'We sent you a password reset link. Please check your email and follow the instructions to reset your password.'
        );
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to send password reset email');
    } finally {
      setLoading(false);
    }
  };

  const toggleMode = () => {
    setMode((current) => (current === 'signin' ? 'signup' : 'signin'));
    setEmail('');
    setPassword('');
    setFullName('');
  };

  const openTermsOfService = async () => {
    const url = 'https://glook.store/terms.html';
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Error', 'Unable to open Terms of Service');
      }
    } catch (error) {
      console.error('Error opening Terms of Service:', error);
      Alert.alert('Error', 'Unable to open Terms of Service');
    }
  };

  const openPrivacyPolicy = async () => {
    const url = 'https://glook.store/privacy.html';
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Error', 'Unable to open Privacy Policy');
      }
    } catch (error) {
      console.error('Error opening Privacy Policy:', error);
      Alert.alert('Error', 'Unable to open Privacy Policy');
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.ivory }]}>
      <LinearGradient
        colors={[palette.paper, palette.ivory, palette.panel]}
        locations={[0, 0.54, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.orb, { backgroundColor: 'rgba(17, 24, 39, 0.06)' }]} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoid}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 16}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.heroSection}>
              <Image
                source={require('../../../assets/glook-lettering.png')}
                style={styles.logo}
                resizeMode="contain"
              />
              <Text style={[styles.title, { color: palette.text, fontFamily: fonts.displayStrong }]}>
                {mode === 'signin' ? 'Welcome back.' : 'Create your account.'}
              </Text>
            </View>

            <BlurView intensity={20} tint="light" style={styles.formContainer}>
              <View style={[styles.formInner, { borderColor: palette.border }]}>
                {mode === 'signup' ? (
                  <View style={[styles.inputContainer, { backgroundColor: 'rgba(255,255,255,0.72)', borderColor: palette.border }]}>
                    <User size={18} color={palette.textMuted} style={styles.inputIcon} />
                    <TextInput
                      style={[styles.input, { color: palette.text, fontFamily: fonts.body }]}
                      placeholder="Full name"
                      placeholderTextColor={palette.textSoft}
                      value={fullName}
                      onChangeText={setFullName}
                      autoCapitalize="words"
                      textContentType="name"
                      returnKeyType="next"
                    />
                  </View>
                ) : null}

                <View style={[styles.inputContainer, { backgroundColor: 'rgba(255,255,255,0.72)', borderColor: palette.border }]}>
                  <Mail size={18} color={palette.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.input, { color: palette.text, fontFamily: fonts.body }]}
                    placeholder="Email"
                    placeholderTextColor={palette.textSoft}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="emailAddress"
                    returnKeyType="next"
                  />
                </View>

                <View style={[styles.inputContainer, { backgroundColor: 'rgba(255,255,255,0.72)', borderColor: palette.border }]}>
                  <Lock size={18} color={palette.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={[styles.input, { color: palette.text, fontFamily: fonts.body }]}
                    placeholder="Password"
                    placeholderTextColor={palette.textSoft}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    textContentType={mode === 'signin' ? 'password' : 'newPassword'}
                    returnKeyType="done"
                    onSubmitEditing={handleEmailAuth}
                  />
                  <TouchableOpacity onPress={() => setShowPassword((current) => !current)} style={styles.eyeIcon}>
                    {showPassword ? (
                      <EyeOff size={18} color={palette.textMuted} />
                    ) : (
                      <Eye size={18} color={palette.textMuted} />
                    )}
                  </TouchableOpacity>
                </View>

                {mode === 'signin' ? (
                  <TouchableOpacity onPress={handleForgotPassword} disabled={loading} style={styles.forgotPasswordWrap}>
                    <Text
                      style={[
                        styles.forgotPasswordText,
                        { color: palette.textMuted, fontFamily: fonts.bodyMedium },
                      ]}
                    >
                      Forgot password?
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={[styles.submitButton, { backgroundColor: palette.ink }, loading && styles.buttonDisabled]}
                  onPress={handleEmailAuth}
                  disabled={loading}
                  activeOpacity={0.9}
                >
                  {loading ? (
                    <ActivityIndicator color={palette.white} />
                  ) : (
                    <Text style={[styles.submitButtonText, { color: palette.white, fontFamily: fonts.bodyStrong }]}>
                      {mode === 'signin' ? 'Sign in' : 'Create account'}
                    </Text>
                  )}
                </TouchableOpacity>

                <View style={styles.divider}>
                  <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
                  <Text style={[styles.dividerText, { color: palette.textSoft, fontFamily: fonts.bodyMedium }]}>
                    or
                  </Text>
                  <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
                </View>

                {!isOAuthAvailable && Constants.executionEnvironment === 'storeClient' ? (
                  <View style={[styles.expoGoBanner, { backgroundColor: 'rgba(255,255,255,0.56)', borderColor: palette.border }]}>
                    <Text style={[styles.expoGoText, { color: palette.textMuted, fontFamily: fonts.body }]}>
                      Google Sign-In needs a development build in Expo Go. For now, use email sign-in or run a native build on device.
                    </Text>
                  </View>
                ) : null}

                {isOAuthAvailable ? (
                  <View style={styles.socialButtons}>
                    <TouchableOpacity
                      style={[styles.socialButton, { backgroundColor: palette.white, borderColor: palette.border }, loading && styles.buttonDisabled]}
                      onPress={handleGoogleAuth}
                      disabled={loading}
                      activeOpacity={0.85}
                    >
                      <View style={styles.socialButtonIcon}>
                        <SvgXml xml={GoogleLogoSvg} width="24" height="24" />
                      </View>
                      <Text style={[styles.socialButtonText, { color: palette.text, fontFamily: fonts.bodyStrong }]}>
                        Continue with Google
                      </Text>
                    </TouchableOpacity>

                    {Platform.OS === 'ios' ? (
                      <TouchableOpacity
                        style={[styles.socialButton, { backgroundColor: palette.ink, borderColor: palette.ink }, loading && styles.buttonDisabled]}
                        onPress={handleAppleSignIn}
                        disabled={loading}
                        activeOpacity={0.85}
                      >
                        <Text style={[styles.socialButtonText, { color: palette.white, fontFamily: fonts.bodyStrong }]}>
                          Continue with Apple
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                {!isOAuthAvailable && isGoogleSignInAvailable ? (
                  <TouchableOpacity
                    style={[styles.socialButton, { backgroundColor: palette.white, borderColor: palette.border }, loading && styles.buttonDisabled]}
                    onPress={handleGoogleAuth}
                    disabled={loading}
                    activeOpacity={0.85}
                  >
                    <View style={styles.socialButtonIcon}>
                      <SvgXml xml={GoogleLogoSvg} width="24" height="24" />
                    </View>
                    <Text style={[styles.socialButtonText, { color: palette.text, fontFamily: fonts.bodyStrong }]}>
                      Continue with Google
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <View style={styles.modeToggle}>
                  <Text style={[styles.modeToggleText, { color: palette.textMuted, fontFamily: fonts.body }]}>
                    {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
                  </Text>
                  <TouchableOpacity onPress={toggleMode}>
                    <Text style={[styles.modeToggleLink, { color: palette.ink, fontFamily: fonts.bodyStrong }]}>
                      {mode === 'signin' ? 'Sign up' : 'Sign in'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.privacyText, { color: palette.textSoft, fontFamily: fonts.body }]}>
                  By continuing, you agree to our{' '}
                  <Text style={[styles.privacyLink, { color: palette.ink, fontFamily: fonts.bodyStrong }]} onPress={openTermsOfService}>
                    Terms of Service
                  </Text>{' '}
                  and{' '}
                  <Text style={[styles.privacyLink, { color: palette.ink, fontFamily: fonts.bodyStrong }]} onPress={openPrivacyPolicy}>
                    Privacy Policy
                  </Text>
                  .
                </Text>
              </View>
            </BlurView>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  orb: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 999,
    top: -120,
    right: -100,
  },
  keyboardAvoid: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 30,
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: 24,
    marginTop: 16,
  },
  logo: {
    width: 180,
    height: 180,
    marginBottom: 16,
  },
  title: {
    fontSize: 32,
    lineHeight: 36,
    textAlign: 'center',
  },
  formContainer: {
    borderRadius: 28,
    overflow: 'hidden',
  },
  formInner: {
    borderWidth: 1,
    padding: 18,
    backgroundColor: 'rgba(249, 250, 251, 0.78)',
  },
  inputContainer: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
  },
  eyeIcon: {
    padding: 6,
  },
  forgotPasswordWrap: {
    alignItems: 'flex-end',
    marginBottom: 6,
  },
  forgotPasswordText: {
    fontSize: 13,
  },
  submitButton: {
    minHeight: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitButtonText: {
    fontSize: 15,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    marginHorizontal: 14,
    fontSize: 13,
  },
  expoGoBanner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  expoGoText: {
    fontSize: 13,
    lineHeight: 20,
  },
  socialButtons: {
    gap: 10,
  },
  socialButton: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  socialButtonIcon: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  socialButtonText: {
    fontSize: 15,
  },
  modeToggle: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 18,
  },
  modeToggleText: {
    fontSize: 14,
  },
  modeToggleLink: {
    fontSize: 14,
  },
  privacyText: {
    marginTop: 16,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  privacyLink: {
    textDecorationLine: 'underline',
  },
});

export default AuthScreen;
