/**
 * SearchProviderSettings.tsx
 * Temporary settings component for testing Google vs Brave Search
 *
 * Allows switching between search providers without editing .env or restarting app
 * Setting persists in AsyncStorage and overrides .env defaults
 */

import React, { useState, useEffect } from 'react';
import { View, Text, Switch, StyleSheet, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@search_provider_override';

type SearchProvider = 'google' | 'brave';

interface SearchProviderPreference {
  provider: SearchProvider;
  enabled: boolean;
}

export const SearchProviderSettings: React.FC = () => {
  const [useBrave, setUseBrave] = useState(false);
  const [loading, setLoading] = useState(true);

  // Load saved preference on mount
  useEffect(() => {
    loadPreference();
  }, []);

  const loadPreference = async () => {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        const preference: SearchProviderPreference = JSON.parse(saved);
        setUseBrave(preference.provider === 'brave' && preference.enabled);
      }
      setLoading(false);
    } catch (error) {
      console.error('Error loading search provider preference:', error);
      setLoading(false);
    }
  };

  const handleToggle = async (value: boolean) => {
    try {
      setUseBrave(value);

      const preference: SearchProviderPreference = {
        provider: value ? 'brave' : 'google',
        enabled: true
      };

      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(preference));

      console.log(`✅ Search provider switched to: ${value ? 'BRAVE' : 'GOOGLE'}`);
    } catch (error) {
      console.error('Error saving search provider preference:', error);
    }
  };

  if (loading) {
    return null;
  }

  return (
    <View style={styles.compactContainer}>
      <Text style={styles.compactLabel}>
        {useBrave ? 'Brave' : 'Google'}
      </Text>
      <Switch
        value={useBrave}
        onValueChange={handleToggle}
        trackColor={{ false: '#767577', true: '#FF6B35' }}
        thumbColor={useBrave ? '#FF6B35' : '#f4f3f4'}
        ios_backgroundColor="#3e3e3e"
      />
    </View>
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
  compactContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compactLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666666',
  },
});
