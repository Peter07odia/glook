import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { colors } from '../../constants/colors';
import { fashionSearch } from '../../services/basicFashionSearch';
import { SEARCH_PROVIDERS } from '../../services/searchProviders';

export default function ProviderDebugTest() {
  const [debugInfo, setDebugInfo] = useState<any>(null);

  useEffect(() => {
    const checkProviders = () => {
      // Check environment variables directly
      const envVars = {
        EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY || 'MISSING',
        EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID: process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || 'MISSING',
        EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED: process.env.EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED || 'MISSING',
      };

      // Check provider metadata
      const providerInfo = {
        brave: SEARCH_PROVIDERS.brave,
        google_shopping: SEARCH_PROVIDERS.google_shopping,
      };

      // Check available providers
      const availableProviders = fashionSearch.getAvailableProviders();

      setDebugInfo({
        envVars,
        providerInfo,
        availableProviders,
        timestamp: new Date().toISOString(),
      });
    };

    checkProviders();
  }, []);

  if (!debugInfo) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Loading debug info...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Provider Debug Information</Text>
      
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Environment Variables</Text>
        {Object.entries(debugInfo.envVars).map(([key, value]) => (
          <Text key={key} style={styles.debugText}>
            {key}: {value === 'MISSING' ? '❌ MISSING' : '✅ SET'}
          </Text>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Provider Metadata</Text>
        {Object.entries(debugInfo.providerInfo).map(([key, provider]: [string, any]) => (
          <View key={key} style={styles.providerBox}>
            <Text style={styles.providerName}>{provider.name}</Text>
            <Text style={styles.debugText}>Type: {provider.type}</Text>
            <Text style={styles.debugText}>Enabled: {provider.isEnabled ? '✅ YES' : '❌ NO'}</Text>
            <Text style={styles.debugText}>Requires Auth: {provider.requiresAuth ? 'YES' : 'NO'}</Text>
            <Text style={styles.debugText}>Features: {provider.features.join(', ')}</Text>
          </View>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Available Providers</Text>
        <Text style={styles.debugText}>
          Count: {debugInfo.availableProviders.length}
        </Text>
        <Text style={styles.debugText}>
          List: [{debugInfo.availableProviders.map((p: string) => `"${p}"`).join(', ')}]
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Expected vs Actual</Text>
        <Text style={styles.debugText}>
          Expected: ["brave", "google_shopping"]
        </Text>
        <Text style={styles.debugText}>
          Actual: [{debugInfo.availableProviders.map((p: string) => `"${p}"`).join(', ')}]
        </Text>
        <Text style={[
          styles.debugText, 
          { color: debugInfo.availableProviders.includes('google_shopping') ? 'green' : 'red' }
        ]}>
          Google Shopping: {debugInfo.availableProviders.includes('google_shopping') ? '✅ FOUND' : '❌ MISSING'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Debug Timestamp</Text>
        <Text style={styles.debugText}>{debugInfo.timestamp}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
    padding: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 20,
  },
  section: {
    marginBottom: 20,
    padding: 12,
    backgroundColor: colors.background.off,
    borderRadius: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
  },
  debugText: {
    fontSize: 12,
    color: colors.text.secondary,
    marginBottom: 4,
    fontFamily: 'monospace',
  },
  providerBox: {
    backgroundColor: colors.white,
    padding: 8,
    borderRadius: 6,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  providerName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 4,
  },
});