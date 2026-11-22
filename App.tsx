import React, { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as NativeSplashScreen from 'expo-splash-screen';
import { AppState as NativeAppState, Image, Linking, StyleSheet as RNStyleSheet, View } from 'react-native';
import { createNavigationContainerRef, LinkingOptions, NavigationContainer } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AsyncStorage from '@react-native-async-storage/async-storage';
import 'react-native-gesture-handler';
import 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { RootNavigator } from './src/navigation/RootNavigator';
import CustomSplashScreen from './src/components/SplashScreen';
import OnboardingFlow from './src/components/onboarding/OnboardingFlow';
import ValueIntroFlow from './src/components/onboarding/ValueIntroFlow';
import AuthScreen from './src/components/auth/AuthScreen';
import AuthStateHandler from './src/components/auth/AuthStateHandler';
import { TryOnProvider } from './src/contexts/TryOnContext';
import { AuthProvider } from './src/contexts/AuthContext';
import { EntryThemeProvider } from './src/contexts/EntryThemeContext';
import { WardrobeImportProvider } from './src/contexts/WardrobeImportContext';
import ProtectedRoute from './src/components/auth/ProtectedRoute';
import ErrorBoundary from './src/components/shared/ErrorBoundary';
import { initializeEnvironmentValidation } from './src/lib/validateEnvironment';
import type { IntroSignal } from './src/lib/entryBrand';
import { LaunchAppState, resolveLaunchState, STORAGE_KEYS } from './src/lib/appLaunchState';
import { useAppFlowStore } from './src/lib/store/appFlowStore';
import { RootStackParamList } from './src/types/navigation';
import { initialStateForTab, loadLastTab, saveLastTab } from './src/lib/lastTab';
import { catalogBrowseService } from './src/services/catalogBrowseService';
import type { InitialState } from '@react-navigation/native';
import { widgetAutomationService } from './src/services/widgetAutomationService';
import { fashionNavigationParams, fashionNotificationTarget, type FashionTarget } from './src/features/chat/fashionNotificationTarget';

// Hold the native launch screen while boot decides between splash and main.
void NativeSplashScreen.preventAutoHideAsync().catch(() => {});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Price-drop notifications carry a watch id rather than a URL path: React
// Navigation 6 allows one path per screen and Profile's is the try-on link.
const navigationRef = createNavigationContainerRef<RootStackParamList>();
let pendingPriceWatchId: string | null = null;
let pendingFashionTarget: FashionTarget | null = null;
const handledNotificationIds = new Set<string>();

function openPriceWatch(priceWatchId: string) {
  if (!navigationRef.isReady()) {
    pendingPriceWatchId = priceWatchId;
    return;
  }
  pendingPriceWatchId = null;
  navigationRef.navigate('Main', {
    screen: 'Profile',
    params: { priceWatchId, priceWatchNonce: Date.now() },
  });
}

function openFashion(target: FashionTarget) {
  if (!navigationRef.isReady()) {
    pendingFashionTarget = target;
    return;
  }
  pendingFashionTarget = null;
  navigationRef.navigate('Main', {
    screen: 'Search',
    params: fashionNavigationParams(target, Date.now()),
  });
}

function handleNotificationResponse(response: Notifications.NotificationResponse) {
  const id = response.notification.request.identifier;
  if (handledNotificationIds.has(id)) return;
  handledNotificationIds.add(id);
  const data = response.notification.request.content.data ?? {};
  if (typeof data.priceWatchId === 'string') {
    openPriceWatch(data.priceWatchId);
    return;
  }
  const fashionTarget = fashionNotificationTarget(data);
  if (fashionTarget) {
    openFashion(fashionTarget);
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    return;
  }
  const url = data.url;
  if (typeof url === 'string' && url.startsWith('colorsoflife://')) {
    void Linking.openURL(url);
  }
}

const navigationLinking: LinkingOptions<RootStackParamList> = {
  prefixes: ['colorsoflife://'],
  config: {
    screens: {
      Main: {
        screens: {
          Profile: 'tryon-result/:tryOnResultId',
          TryOn: 'try-on',
          Search: 'planner',
        },
      },
    },
  },
};

const enableVerboseLogs = process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS === 'true';
const enablePipelineLogs = process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS === 'true';

if (!enableVerboseLogs && !enablePipelineLogs) {
  const noop = () => {};
  console.log = noop;
  console.info = noop;
  console.debug = noop;
}

// Reads the persisted flags that decide where a cold launch goes.
async function readStoredLaunchState(): Promise<LaunchAppState> {
  // Add timeout to AsyncStorage operations for production builds
  const getItemWithTimeout = async (key: string, timeout = 2000) => {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`AsyncStorage timeout for ${key}`)), timeout)
    );
    return Promise.race([AsyncStorage.getItem(key), timeoutPromise]);
  };

  // Get app state with shorter timeout and parallel execution
  const [hasCompletedOnboarding, isAuthenticated, hasSeenValueIntro] = await Promise.allSettled([
    getItemWithTimeout(STORAGE_KEYS.onboardingComplete),
    getItemWithTimeout(STORAGE_KEYS.auth),
    getItemWithTimeout(STORAGE_KEYS.valueIntroSeen),
  ]);

  const onboardingComplete =
    hasCompletedOnboarding.status === 'fulfilled' &&
    hasCompletedOnboarding.value === 'true';
  const userAuthenticated =
    isAuthenticated.status === 'fulfilled' &&
    isAuthenticated.value === 'true';
  const valueIntroSeen =
    hasSeenValueIntro.status === 'fulfilled' &&
    hasSeenValueIntro.value === 'true';
  const hasStorageError =
    hasCompletedOnboarding.status === 'rejected' ||
    isAuthenticated.status === 'rejected' ||
    hasSeenValueIntro.status === 'rejected';

  console.log('📊 App: Storage state -', {
    hasCompletedOnboarding: onboardingComplete,
    isAuthenticated: userAuthenticated,
    hasSeenValueIntro: valueIntroSeen,
    hasStorageError,
  });

  // Resolve what comes AFTER the logo screen
  return resolveLaunchState({
    hasCompletedOnboarding: onboardingComplete,
    isAuthenticated: userAuthenticated,
    hasSeenValueIntro: valueIntroSeen,
    hasStorageError,
  });
}

// 'boot' = deciding where to go while the native launch screen stays up.
type AppState = 'boot' | 'splash' | LaunchAppState;

// Logo asset — shown between splash video and intro slides

export default function App() {
  const [appState, setAppState] = useState<AppState>('boot');
  const [restoredNavigationState, setRestoredNavigationState] = useState<InitialState | undefined>();
  const [introSignal, setIntroSignal] = useState<IntroSignal | undefined>();
  const [resolvedPostLogoState, setResolvedPostLogoState] = useState<LaunchAppState>('intro');
  const pendingRoute = useAppFlowStore((state) => state.pendingRoute);
  const clearPendingRoute = useAppFlowStore((state) => state.clearPendingRoute);

  useEffect(() => {
    const refreshWidget = () => {
      void widgetAutomationService.refreshWidget().catch(() => {});
    };
    refreshWidget();
    const subscription = NativeAppState.addEventListener('change', state => {
      if (state === 'active') refreshWidget();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (pendingRoute !== 'onboarding') {
      return;
    }

    clearPendingRoute();
    setIntroSignal(undefined);
    setAppState('onboarding');
  }, [clearPendingRoute, pendingRoute]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    // A tap that cold-launched the app may arrive before the listener exists.
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        const data = response?.notification.request.content.data;
        if (response && (typeof data?.priceWatchId === 'string' || fashionNotificationTarget(data))) {
          handleNotificationResponse(response);
        }
      })
      .catch(() => {});

    return () => subscription.remove();
  }, []);

  // Signed-in users skip the splash video and reopen on the tab they last used,
  // so a relaunch after iOS reclaimed the app's memory feels like a resume.
  useEffect(() => {
    let cancelled = false;
    // Start the Discover catalog now (public data, disk cache first) so the feed
    // has items ready by the time the launch screen or splash finishes.
    catalogBrowseService.prefetch();
    (async () => {
      let next: AppState = 'splash';
      try {
        if ((await readStoredLaunchState()) === 'main') {
          next = 'main';
          // A deep link that cold-launched the app decides the screen instead.
          const [lastTab, initialUrl] = await Promise.all([
            loadLastTab().catch(() => null),
            Linking.getInitialURL().catch(() => null),
          ]);
          if (lastTab && !initialUrl && !cancelled) {
            setRestoredNavigationState(initialStateForTab(lastTab));
          }
        }
      } catch (error) {
        console.warn('Launch state lookup failed; showing splash.', error);
      }
      if (!cancelled) setAppState(current => (current === 'boot' ? next : current));
    })();
    // Never strand the user on the launch screen if storage or linking stalls.
    const fallback = setTimeout(() => {
      setAppState(current => (current === 'boot' ? 'splash' : current));
    }, 3000);
    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, []);

  // Keep the native launch screen up until boot has picked a destination.
  useEffect(() => {
    if (appState === 'boot') return;
    void NativeSplashScreen.hideAsync().catch(() => {});
  }, [appState]);

  // Skip logo hold — go straight to the resolved next state
  useEffect(() => {
    if (appState !== 'logo') return;
    setAppState(resolvedPostLogoState);
  }, [appState, resolvedPostLogoState]);

  const handleSplashFinish = async () => {
    console.log('🚀 App: handleSplashFinish called - STARTING');

    try {
      // Validate environment configuration early
      const envValidation = initializeEnvironmentValidation();

      if (!envValidation.isValid) {
        console.error('❌ App: Critical environment variables missing - app functionality may be limited');
        console.error('❌ Missing variables:', envValidation.errors);
      }

      const nextState = await readStoredLaunchState();

      setIntroSignal(undefined);
      setResolvedPostLogoState(nextState);
      setAppState('logo');

      console.log('🎉 App: handleSplashFinish → logo screen');
    } catch (error) {
      console.error('❌ App: Error in handleSplashFinish:', error);
      setIntroSignal(undefined);
      setResolvedPostLogoState('onboarding');
      setAppState('logo');
    }
  };

  const handleIntroComplete = async (selectedIntroSignal?: IntroSignal) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.valueIntroSeen, 'true');
    } catch (error) {
      console.error('❌ App: Failed to persist value intro gate:', error);
    }

    setIntroSignal(selectedIntroSignal);
    // Auth comes before onboarding so profile data can persist
    setAppState('auth');
  };

  const handleOnboardingComplete = () => {
    setIntroSignal(undefined);
    // User is already authenticated at this point — go to main app
    setAppState('main');
  };

  const handleAuthComplete = async () => {
    try {
      const onboardingDone = await AsyncStorage.getItem(STORAGE_KEYS.onboardingComplete);
      if (onboardingDone === 'true') {
        setIntroSignal(undefined);
        setAppState('main');
      } else {
        // User just authenticated — now collect their preferences
        setAppState('onboarding');
      }
    } catch (error) {
      console.error('❌ App: Failed to check onboarding state after auth:', error);
      setAppState('onboarding');
    }
  };



  const renderAppContent = () => {
    if (appState === 'boot') {
      return null;
    }

    if (appState === 'splash') {
      return <CustomSplashScreen onFinish={handleSplashFinish} />;
    }

    if (appState === 'logo') {
      return null; // Transitional state — immediately advances to next screen
    }

    if (appState === 'intro') {
      return <ValueIntroFlow onComplete={handleIntroComplete} />;
    }

    if (appState === 'onboarding') {
      return (
        <AuthProvider>
          <OnboardingFlow onComplete={handleOnboardingComplete} introSignal={introSignal} />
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
          <WardrobeImportProvider>
            <TryOnProvider>
              <NavigationContainer
                ref={navigationRef}
                linking={navigationLinking}
                initialState={restoredNavigationState}
                onStateChange={state => {
                  void saveLastTab(state).catch(() => {});
                }}
                onReady={() => {
                  if (pendingPriceWatchId) openPriceWatch(pendingPriceWatchId);
                  if (pendingFashionTarget) openFashion(pendingFashionTarget);
                }}
              >
                <RootNavigator />
                <StatusBar style="auto" />
              </NavigationContainer>
            </TryOnProvider>
          </WardrobeImportProvider>
        </ProtectedRoute>
      </AuthProvider>
    );
  };

  return (
    <GestureHandlerRootView style={styles.gestureRoot} onLayout={() => {
      // The React surface is ready; do not leave the native launch image
      // covering the intro or signed-in app after a development reload.
      if (appState !== 'boot') void NativeSplashScreen.hideAsync().catch(() => {});
    }}>
      <EntryThemeProvider>
        <SafeAreaProvider>
          <ErrorBoundary
            onError={(error, errorInfo) => {
              console.error('🚨 Global Error Boundary caught error:', error, errorInfo);
            }}
            onRetry={() => {
              setAppState('splash');
            }}
          >
            {renderAppContent()}
          </ErrorBoundary>
        </SafeAreaProvider>
      </EntryThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = RNStyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
});
