import React, { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AsyncStorage from '@react-native-async-storage/async-storage';
import 'react-native-gesture-handler';
import 'react-native-reanimated';

import { RootNavigator } from './src/navigation/RootNavigator';
import CustomSplashScreen from './src/components/SplashScreen';
import OnboardingFlow from './src/components/onboarding/OnboardingFlow';
import AuthScreen from './src/components/auth/AuthScreen';
import AuthStateHandler from './src/components/auth/AuthStateHandler';
import { TryOnProvider } from './src/contexts/TryOnContext';
import { AuthProvider } from './src/contexts/AuthContext';
import ProtectedRoute from './src/components/auth/ProtectedRoute';
import ErrorBoundary from './src/components/shared/ErrorBoundary';
import { initializeEnvironmentValidation } from './src/lib/validateEnvironment';
import { AppStripeProvider } from './src/providers/AppStripeProvider';

const enableVerboseLogs = process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS === 'true';
const enablePipelineLogs = process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS === 'true';

if (!enableVerboseLogs && !enablePipelineLogs) {
  const noop = () => {};
  console.log = noop;
  console.info = noop;
  console.debug = noop;
}

type AppState = 'splash' | 'onboarding' | 'auth' | 'main';

export default function App() {
  const [appState, setAppState] = useState<AppState>('splash');


  const handleSplashFinish = async () => {
    console.log('🚀 App: handleSplashFinish called - STARTING');

    try {
      // Validate environment configuration early
      console.log('🔍 App: Step 1 - Running environment validation...');

      // Debug: Log environment variable availability for production debugging
      console.log('🔧 DEBUG: Environment Variables Status:', {
        supabase: !!process.env.EXPO_PUBLIC_SUPABASE_URL ? '✅' : '❌',
        supabaseKey: !!process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ? '✅' : '❌',
        googleWeb: !!process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ? '✅' : '❌',
        googleIos: !!process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ? '✅' : '❌',
        openai: !!process.env.EXPO_PUBLIC_OPENAI_API_KEY ? '✅' : '❌',
        googleShopping: !!process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY ? '✅' : '❌',
      });

      console.log('🔍 App: Step 2 - Calling initializeEnvironmentValidation...');
      const envValidation = initializeEnvironmentValidation();
      console.log('🔍 App: Step 3 - Environment validation complete', { isValid: envValidation.isValid });

      if (!envValidation.isValid) {
        console.error('❌ App: Critical environment variables missing - app functionality may be limited');
        console.error('❌ Missing variables:', envValidation.errors);
        // Continue anyway but log the issues for debugging
      }

      // Check if user has completed onboarding and is authenticated
      console.log('🔍 App: Step 4 - Checking AsyncStorage for app state...');

      // Add timeout to AsyncStorage operations for production builds
      const getItemWithTimeout = async (key: string, timeout = 2000) => {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`AsyncStorage timeout for ${key}`)), timeout)
        );
        return Promise.race([AsyncStorage.getItem(key), timeoutPromise]);
      };

      // Check environment variables are available
      const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
      console.log('🔍 App: Step 5 - Supabase URL check:', !!supabaseUrl);
      if (!supabaseUrl) {
        console.warn('⚠️ App: Supabase URL not found in environment - this may cause issues');
        console.warn('⚠️ This usually means EAS secrets are not configured correctly');
      }

      // Get app state with shorter timeout and parallel execution
      console.log('🔍 App: Step 6 - Reading from AsyncStorage...');
      const [hasCompletedOnboarding, isAuthenticated] = await Promise.allSettled([
        getItemWithTimeout('hasCompletedOnboarding'),
        getItemWithTimeout('isAuthenticated')
      ]);

      console.log('🔍 App: Step 7 - AsyncStorage read complete');

      const onboardingComplete = hasCompletedOnboarding.status === 'fulfilled' &&
                                 hasCompletedOnboarding.value === 'true';
      const userAuthenticated = isAuthenticated.status === 'fulfilled' &&
                               isAuthenticated.value === 'true';

      console.log('📊 App: Storage state -', {
        hasCompletedOnboarding: onboardingComplete,
        isAuthenticated: userAuthenticated,
        onboardingStatus: hasCompletedOnboarding.status,
        authStatus: isAuthenticated.status
      });

      console.log('🔍 App: Step 8 - Determining next app state...');

      if (onboardingComplete && userAuthenticated) {
        console.log('✅ App: User onboarded and authenticated -> main app');
        setAppState('main');
      } else if (onboardingComplete) {
        console.log('✅ App: User onboarded but not authenticated -> auth');
        setAppState('auth');
      } else {
        console.log('✅ App: User not onboarded -> onboarding');
        setAppState('onboarding');
      }

      console.log('🎉 App: handleSplashFinish COMPLETED SUCCESSFULLY');
    } catch (error) {
      console.error('❌ App: OUTER CATCH - Error in handleSplashFinish:', error);
      console.error('❌ App: Error details:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined
      });
      // Default to onboarding if we can't check - CRITICAL for production
      console.log('🔄 App: Defaulting to onboarding due to error');
      setAppState('onboarding');
    }
  };

  const handleOnboardingComplete = () => {
    setAppState('auth');
  };

  const handleAuthComplete = () => {
    setAppState('main');
  };



  const renderAppContent = () => {
    if (appState === 'splash') {
      return <CustomSplashScreen onFinish={handleSplashFinish} />;
    }

    if (appState === 'onboarding') {
      return (
        <AuthProvider>
          <OnboardingFlow onComplete={handleOnboardingComplete} />
        </AuthProvider>
      );
    }

    if (appState === 'auth') {
      return (
        <AuthProvider>
          <AuthStateHandler onAuthComplete={handleAuthComplete}>
            <AuthScreen />
          </AuthStateHandler>
        </AuthProvider>
      );
    }

    return (
      <AuthProvider>
        <ProtectedRoute>
          <TryOnProvider>
            <NavigationContainer>
              <RootNavigator />
              <StatusBar style="auto" />
            </NavigationContainer>
          </TryOnProvider>
        </ProtectedRoute>
      </AuthProvider>
    );
  };

  return (
    <AppStripeProvider>
      <SafeAreaProvider>
        <ErrorBoundary
          onError={(error, errorInfo) => {
            console.error('🚨 Global Error Boundary caught error:', error, errorInfo);
          }}
          onRetry={() => {
            // Reset to splash to restart app flow
            setAppState('splash');
          }}
        >
          {renderAppContent()}
        </ErrorBoundary>
      </SafeAreaProvider>
    </AppStripeProvider>
  );
}
