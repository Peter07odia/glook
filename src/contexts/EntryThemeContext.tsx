import React, { createContext, useContext, useMemo } from 'react';
import { Platform } from 'react-native';
import { useFonts } from 'expo-font';
import {
  CormorantGaramond_600SemiBold,
  CormorantGaramond_700Bold,
} from '@expo-google-fonts/cormorant-garamond';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { entryBrand, entryPalette } from '../lib/entryBrand';

const fallbackDisplayFamily = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

const fallbackBodyFamily = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
});

interface EntryThemeContextValue {
  fontsLoaded: boolean;
  fonts: {
    display: string;
    displayStrong: string;
    body: string;
    bodyMedium: string;
    bodyStrong: string;
  };
  brand: typeof entryBrand;
  palette: typeof entryPalette;
}

const EntryThemeContext = createContext<EntryThemeContextValue>({
  fontsLoaded: false,
  fonts: {
    display: fallbackDisplayFamily,
    displayStrong: fallbackDisplayFamily,
    body: fallbackBodyFamily,
    bodyMedium: fallbackBodyFamily,
    bodyStrong: fallbackBodyFamily,
  },
  brand: entryBrand,
  palette: entryPalette,
});

export function EntryThemeProvider({ children }: { children: React.ReactNode }) {
  const [fontsLoaded] = useFonts({
    CormorantGaramond_600SemiBold,
    CormorantGaramond_700Bold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });

  const value = useMemo<EntryThemeContextValue>(
    () => ({
      fontsLoaded,
      fonts: {
        display: fontsLoaded ? 'CormorantGaramond_600SemiBold' : fallbackDisplayFamily,
        displayStrong: fontsLoaded ? 'CormorantGaramond_700Bold' : fallbackDisplayFamily,
        body: fontsLoaded ? 'Manrope_400Regular' : fallbackBodyFamily,
        bodyMedium: fontsLoaded ? 'Manrope_500Medium' : fallbackBodyFamily,
        bodyStrong: fontsLoaded ? 'Manrope_600SemiBold' : fallbackBodyFamily,
      },
      brand: entryBrand,
      palette: entryPalette,
    }),
    [fontsLoaded]
  );

  return <EntryThemeContext.Provider value={value}>{children}</EntryThemeContext.Provider>;
}

export function useEntryTheme() {
  return useContext(EntryThemeContext);
}
