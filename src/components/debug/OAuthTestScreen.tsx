/**
 * OAuth Test Screen - Mobile OAuth Flow Testing Component
 *
 * This component provides a comprehensive testing interface for the OAuth implementation
 * specifically designed for mobile device testing where simulators have limitations.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Platform
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../../contexts/AuthContext';
import { OAuthService } from '../../services/oauthService';
import { supabase } from '../../lib/supabase';

interface TestResult {
  name: string;
  status: 'pending' | 'running' | 'passed' | 'failed';
  message?: string;
  duration?: number;
}

interface OAuthTestProps {
  onClose: () => void;
}

export const OAuthTestScreen: React.FC<OAuthTestProps> = ({ onClose }) => {
  const [tests, setTests] = useState<TestResult[]>([
    { name: 'Environment Configuration', status: 'pending' },
    { name: 'Supabase Connection', status: 'pending' },
    { name: 'OAuth Service Initialization', status: 'pending' },
    { name: 'Google OAuth Flow Initiation', status: 'pending' },
    { name: 'OAuth State Management', status: 'pending' },
    { name: 'Deep Link Configuration', status: 'pending' },
    { name: 'AsyncStorage Functionality', status: 'pending' },
    { name: 'Platform-Specific Features', status: 'pending' }
  ]);

  const [isRunning, setIsRunning] = useState(false);
  const [currentTestIndex, setCurrentTestIndex] = useState(-1);
  const [summary, setSummary] = useState<{
    total: number;
    passed: number;
    failed: number;
    duration: number;
  } | null>(null);

  const { signInWithOAuth, user } = useAuth();

  const updateTestStatus = (index: number, status: TestResult['status'], message?: string, duration?: number) => {
    setTests(prev => prev.map((test, i) =>
      i === index ? { ...test, status, message, duration } : test
    ));
  };

  const runTest = async (index: number, testFunction: () => Promise<void>): Promise<boolean> => {
    setCurrentTestIndex(index);
    updateTestStatus(index, 'running');

    const startTime = Date.now();

    try {
      await testFunction();
      const duration = Date.now() - startTime;
      updateTestStatus(index, 'passed', 'Test completed successfully', duration);
      return true;
    } catch (error) {
      const duration = Date.now() - startTime;
      const message = error instanceof Error ? error.message : 'Unknown error occurred';
      updateTestStatus(index, 'failed', message, duration);
      return false;
    }
  };

  const testEnvironmentConfiguration = async () => {
    const requiredEnvVars = [
      'EXPO_PUBLIC_SUPABASE_URL',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
      'EXPO_PUBLIC_GOOGLE_CLIENT_ID',
      'EXPO_PUBLIC_APP_SCHEME'
    ];

    const missing = requiredEnvVars.filter(envVar => !process.env[envVar]);

    if (missing.length > 0) {
      throw new Error(`Missing environment variables: ${missing.join(', ')}`);
    }

    // Validate URLs
    if (!process.env.EXPO_PUBLIC_SUPABASE_URL?.startsWith('https://')) {
      throw new Error('Invalid Supabase URL format');
    }
  };

  const testSupabaseConnection = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('count')
      .limit(1);

    if (error && error.code !== 'PGRST116') {
      throw new Error(`Supabase connection failed: ${error.message}`);
    }
  };

  const testOAuthServiceInitialization = async () => {
    try {
      // Test if OAuth service can be instantiated
      const isAvailable = await OAuthService.isOAuthAvailable();

      if (!isAvailable) {
        throw new Error('OAuth service is not available on this platform');
      }

      // Test PKCE parameter generation
      const { codeVerifier, codeChallenge } = OAuthService.generatePKCEChallenge();

      if (!codeVerifier || !codeChallenge) {
        throw new Error('PKCE parameter generation failed');
      }

      if (codeVerifier.length < 43) {
        throw new Error('Code verifier is too short (minimum 43 characters required)');
      }
    } catch (error) {
      throw new Error(`OAuth service initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const testGoogleOAuthFlowInitiation = async () => {
    try {
      // This doesn't complete the full flow, just tests initiation
      const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/oauth-bff/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`
        },
        body: JSON.stringify({
          provider: 'google',
          platform: Platform.OS,
          deviceId: 'test-device-' + Date.now()
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(`OAuth initiation failed: ${data.error || response.statusText}`);
      }

      if (!data.authUrl) {
        throw new Error('OAuth initiation did not return authUrl');
      }

      if (!data.authUrl.includes('oauth2/v2/auth')) {
        throw new Error('Auth URL does not appear to be a valid Google OAuth URL');
      }
    } catch (error) {
      throw new Error(`Google OAuth flow initiation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const testOAuthStateManagement = async () => {
    try {
      // Test storing and retrieving OAuth state
      const testState = {
        codeVerifier: 'test-code-verifier-' + Date.now(),
        state: 'test-state-' + Date.now(),
        provider: 'google' as const,
        platform: Platform.OS
      };

      await AsyncStorage.setItem('oauth_test_state', JSON.stringify(testState));

      const retrievedState = await AsyncStorage.getItem('oauth_test_state');

      if (!retrievedState) {
        throw new Error('Failed to retrieve OAuth state from AsyncStorage');
      }

      const parsedState = JSON.parse(retrievedState);

      if (parsedState.codeVerifier !== testState.codeVerifier) {
        throw new Error('OAuth state was corrupted during storage/retrieval');
      }

      // Clean up test data
      await AsyncStorage.removeItem('oauth_test_state');
    } catch (error) {
      throw new Error(`OAuth state management test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const testDeepLinkConfiguration = async () => {
    try {
      const { Linking } = require('expo-linking');

      // Test if the app scheme is properly configured
      const url = await Linking.createURL('oauth/callback');

      if (!url.includes(process.env.EXPO_PUBLIC_APP_SCHEME || 'colorsoflife')) {
        throw new Error('App scheme not properly configured for deep linking');
      }

      // Test URL parsing
      const parsed = Linking.parse(url);

      if (!parsed.scheme) {
        throw new Error('Failed to parse deep link URL scheme');
      }
    } catch (error) {
      throw new Error(`Deep link configuration test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const testAsyncStorageFunctionality = async () => {
    try {
      const testKey = 'oauth_test_' + Date.now();
      const testValue = { test: 'data', timestamp: Date.now() };

      // Test storing
      await AsyncStorage.setItem(testKey, JSON.stringify(testValue));

      // Test retrieving
      const retrieved = await AsyncStorage.getItem(testKey);

      if (!retrieved) {
        throw new Error('AsyncStorage failed to store/retrieve data');
      }

      const parsed = JSON.parse(retrieved);

      if (parsed.test !== testValue.test) {
        throw new Error('AsyncStorage data was corrupted');
      }

      // Test removing
      await AsyncStorage.removeItem(testKey);

      const afterRemoval = await AsyncStorage.getItem(testKey);

      if (afterRemoval !== null) {
        throw new Error('AsyncStorage failed to remove data');
      }
    } catch (error) {
      throw new Error(`AsyncStorage functionality test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const testPlatformSpecificFeatures = async () => {
    try {
      if (Platform.OS === 'ios') {
        // Test iOS-specific OAuth features
        const { AuthSession } = require('expo-auth-session');

        if (!AuthSession.useAuthRequest) {
          throw new Error('expo-auth-session not properly configured for iOS');
        }
      } else if (Platform.OS === 'android') {
        // Test Android-specific OAuth features
        const { AuthSession } = require('expo-auth-session');

        if (!AuthSession.useAuthRequest) {
          throw new Error('expo-auth-session not properly configured for Android');
        }
      }

      // Test SecureStore availability (should be available on both platforms)
      const { SecureStore } = require('expo-secure-store');

      if (!SecureStore.setItemAsync) {
        throw new Error('expo-secure-store not available on this platform');
      }
    } catch (error) {
      throw new Error(`Platform-specific features test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const runAllTests = async () => {
    setIsRunning(true);
    setCurrentTestIndex(-1);
    setSummary(null);

    const testFunctions = [
      testEnvironmentConfiguration,
      testSupabaseConnection,
      testOAuthServiceInitialization,
      testGoogleOAuthFlowInitiation,
      testOAuthStateManagement,
      testDeepLinkConfiguration,
      testAsyncStorageFunctionality,
      testPlatformSpecificFeatures
    ];

    const startTime = Date.now();
    let passed = 0;
    let failed = 0;

    for (let i = 0; i < testFunctions.length; i++) {
      const success = await runTest(i, testFunctions[i]);
      if (success) {
        passed++;
      } else {
        failed++;
      }
    }

    const totalDuration = Date.now() - startTime;

    setSummary({
      total: testFunctions.length,
      passed,
      failed,
      duration: totalDuration
    });

    setCurrentTestIndex(-1);
    setIsRunning(false);
  };

  const testActualOAuthFlow = async () => {
    Alert.alert(
      'Test OAuth Flow',
      'This will test the actual Google OAuth flow. You will be redirected to Google for authentication.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Test OAuth',
          onPress: async () => {
            try {
              setIsRunning(true);
              const result = await signInWithOAuth('google');

              if (result.error) {
                Alert.alert('OAuth Test Failed', result.error.message);
              } else {
                Alert.alert('OAuth Test Successful', 'OAuth flow completed successfully!');
              }
            } catch (error) {
              Alert.alert('OAuth Test Error', error instanceof Error ? error.message : 'Unknown error');
            } finally {
              setIsRunning(false);
            }
          }
        }
      ]
    );
  };

  const getStatusColor = (status: TestResult['status']) => {
    switch (status) {
      case 'passed': return '#10B981';
      case 'failed': return '#EF4444';
      case 'running': return '#3B82F6';
      default: return '#6B7280';
    }
  };

  const getStatusIcon = (status: TestResult['status']) => {
    switch (status) {
      case 'passed': return '✅';
      case 'failed': return '❌';
      case 'running': return '🔄';
      default: return '⏳';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>OAuth Integration Tests</Text>
        <TouchableOpacity onPress={onClose} style={styles.closeButton}>
          <Text style={styles.closeButtonText}>✕</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content}>
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.button, styles.primaryButton]}
            onPress={runAllTests}
            disabled={isRunning}
          >
            {isRunning ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Run All Tests</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.secondaryButton]}
            onPress={testActualOAuthFlow}
            disabled={isRunning}
          >
            <Text style={styles.secondaryButtonText}>Test OAuth Flow</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.testsContainer}>
          {tests.map((test, index) => (
            <View key={index} style={styles.testItem}>
              <View style={styles.testHeader}>
                <Text style={styles.testIcon}>{getStatusIcon(test.status)}</Text>
                <Text style={[styles.testName, { color: getStatusColor(test.status) }]}>
                  {test.name}
                </Text>
                {test.duration && (
                  <Text style={styles.testDuration}>{test.duration}ms</Text>
                )}
              </View>
              {test.message && (
                <Text style={[
                  styles.testMessage,
                  { color: test.status === 'failed' ? '#EF4444' : '#6B7280' }
                ]}>
                  {test.message}
                </Text>
              )}
              {index === currentTestIndex && test.status === 'running' && (
                <ActivityIndicator style={styles.testLoader} size="small" color="#3B82F6" />
              )}
            </View>
          ))}
        </View>

        {summary && (
          <View style={styles.summary}>
            <Text style={styles.summaryTitle}>Test Summary</Text>
            <Text style={styles.summaryText}>
              Passed: {summary.passed} | Failed: {summary.failed} | Total: {summary.total}
            </Text>
            <Text style={styles.summaryText}>
              Duration: {(summary.duration / 1000).toFixed(2)}s
            </Text>
            <Text style={[
              styles.summaryResult,
              { color: summary.failed === 0 ? '#10B981' : '#EF4444' }
            ]}>
              {summary.failed === 0 ? '🎉 All tests passed!' : '⚠️ Some tests failed'}
            </Text>
          </View>
        )}

        {user && (
          <View style={styles.userInfo}>
            <Text style={styles.userInfoTitle}>Current User</Text>
            <Text style={styles.userInfoText}>Email: {user.email}</Text>
            <Text style={styles.userInfoText}>Provider: {user.app_metadata?.provider || 'unknown'}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB'
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB'
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#111827'
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center'
  },
  closeButtonText: {
    fontSize: 16,
    color: '#6B7280'
  },
  content: {
    flex: 1,
    padding: 16
  },
  buttonContainer: {
    marginBottom: 24
  },
  button: {
    height: 48,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12
  },
  primaryButton: {
    backgroundColor: '#3B82F6'
  },
  secondaryButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB'
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600'
  },
  secondaryButtonText: {
    color: '#374151',
    fontSize: 16,
    fontWeight: '600'
  },
  testsContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 24
  },
  testItem: {
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6'
  },
  testHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4
  },
  testIcon: {
    fontSize: 16,
    marginRight: 8
  },
  testName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500'
  },
  testDuration: {
    fontSize: 12,
    color: '#6B7280'
  },
  testMessage: {
    fontSize: 12,
    marginTop: 4,
    marginLeft: 24
  },
  testLoader: {
    alignSelf: 'flex-start',
    marginLeft: 24,
    marginTop: 8
  },
  summary: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 24
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 8
  },
  summaryText: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4
  },
  summaryResult: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 8
  },
  userInfo: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16
  },
  userInfoTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 8
  },
  userInfoText: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4
  }
});

export default OAuthTestScreen;