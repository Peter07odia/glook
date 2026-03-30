/**
 * SearchProviderSettings.tsx
 * Settings component for switching between search providers.
 *
 * Cycles through: Google → SerpAPI → Brave
 * Setting persists in AsyncStorage and overrides .env defaults.
 */

import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../../constants/colors';

const STORAGE_KEY = '@search_provider_override';

export type SearchProvider = 'google' | 'brave' | 'serpapi';

interface SearchProviderPreference {
  provider: SearchProvider;
  enabled: boolean;
}

const PROVIDER_ORDER: SearchProvider[] = ['google', 'serpapi', 'brave'];

const PROVIDER_LABELS: Record<SearchProvider, string> = {
  google: 'Google',
  serpapi: 'Shop',
  brave: 'Brave',
};

export const SearchProviderSettings: React.FC = () => {
  const [provider, setProvider] = useState<SearchProvider>('google');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPreference();
  }, []);

  const loadPreference = async () => {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        const preference: SearchProviderPreference = JSON.parse(saved);
        if (preference.enabled && PROVIDER_ORDER.includes(preference.provider)) {
          setProvider(preference.provider);
        }
      }
      setLoading(false);
    } catch (error) {
      console.error('Error loading search provider preference:', error);
      setLoading(false);
    }
  };

  const handleCycle = async () => {
    try {
      const currentIndex = PROVIDER_ORDER.indexOf(provider);
      const nextProvider = PROVIDER_ORDER[(currentIndex + 1) % PROVIDER_ORDER.length];

      setProvider(nextProvider);

      const preference: SearchProviderPreference = {
        provider: nextProvider,
        enabled: true,
      };

      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(preference));
      console.log(`✅ Search provider switched to: ${nextProvider.toUpperCase()}`);
    } catch (error) {
      console.error('Error saving search provider preference:', error);
    }
  };

  if (loading) {
    return null;
  }

  return (
    <TouchableOpacity onPress={handleCycle} activeOpacity={0.7}>
      <View style={styles.badge}>
        <Text style={styles.label}>{PROVIDER_LABELS[provider]}</Text>
      </View>
    </TouchableOpacity>
  );
};

// Helper function to get current search provider setting
export const getSearchProviderOverride = async (): Promise<SearchProvider | null> => {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (!saved) return null;

    const preference: SearchProviderPreference = JSON.parse(saved);
    return preference.enabled ? preference.provider : null;
  } catch (error) {
    console.error('Error reading search provider override:', error);
    return null;
  }
};

// Helper function to clear override (revert to .env defaults)
export const clearSearchProviderOverride = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
    console.log('✅ Search provider override cleared - reverting to .env defaults');
  } catch (error) {
    console.error('Error clearing search provider override:', error);
  }
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.primary + '18',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
});
