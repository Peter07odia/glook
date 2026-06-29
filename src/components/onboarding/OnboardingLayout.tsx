import React from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { entryPalette } from '../../lib/entryBrand';
import { useEntryTheme } from '../../contexts/EntryThemeContext';

interface OnboardingLayoutProps {
  step: number;
  totalSteps?: number;
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onSkip?: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

export const onboardingTheme = {
  background: entryPalette.ivory,
  surface: entryPalette.paper,
  surfaceMuted: entryPalette.panel,
  border: entryPalette.border,
  text: entryPalette.text,
  muted: entryPalette.textMuted,
  accent: entryPalette.ink,
} as const;

export default function OnboardingLayout({
  step,
  totalSteps = 5,
  title,
  subtitle,
  onBack,
  onSkip,
  children,
  footer,
  contentStyle,
}: OnboardingLayoutProps) {
  const { brand, fonts, palette } = useEntryTheme();
  const insets = useSafeAreaInsets();
  const progress = Math.min(Math.max(step / totalSteps, 0), 1);
  const topControlsPadding = Math.max(insets.top + 52, 72);

  return (
    <SafeAreaView
      edges={['bottom']}
      style={[styles.container, { backgroundColor: onboardingTheme.background }]}
    >
      <View style={[styles.inner, { paddingTop: topControlsPadding }]}>
        <View style={styles.topRow}>
          {onBack ? (
            <TouchableOpacity style={styles.textButton} onPress={onBack} activeOpacity={0.8}>
              <Text
                style={[
                  styles.textButtonLabel,
                  { color: palette.textMuted, fontFamily: fonts.bodyStrong },
                ]}
              >
                Back
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.sideSpace} />
          )}

          <Text
            style={[styles.stepLabel, { color: palette.textSoft, fontFamily: fonts.bodyStrong }]}
          >
            Step {step} of {totalSteps}
          </Text>

          {onSkip ? (
            <TouchableOpacity style={styles.textButton} onPress={onSkip} activeOpacity={0.8}>
              <Text
                style={[
                  styles.textButtonLabel,
                  { color: palette.textMuted, fontFamily: fonts.bodyStrong },
                ]}
              >
                Skip
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.sideSpace} />
          )}
        </View>

        <View style={[styles.progressTrack, { backgroundColor: palette.border }]}>
          <View
            style={[
              styles.progressFill,
              { width: `${progress * 100}%`, backgroundColor: palette.ink },
            ]}
          />
        </View>

        <View style={styles.header}>
          <Text style={[styles.title, { color: palette.text, fontFamily: fonts.displayStrong }]}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: palette.textMuted, fontFamily: fonts.body }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={[styles.content, contentStyle]}>{children}</View>

        {footer ? <View style={[styles.footer, { borderTopColor: palette.border }]}>{footer}</View> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: onboardingTheme.background,
  },
  inner: {
    flex: 1,
    paddingHorizontal: 24,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideSpace: {
    width: 48,
  },
  textButton: {
    minWidth: 48,
    paddingVertical: 8,
  },
  textButtonLabel: {
    fontSize: 14,
  },
  stepLabel: {
    fontSize: 13,
  },
  progressTrack: {
    height: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  header: {
    marginTop: 26,
    marginBottom: 24,
  },
  title: {
    fontSize: 38,
    lineHeight: 40,
  },
  subtitle: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 24,
  },
  content: {
    flex: 1,
  },
  footer: {
    borderTopWidth: 1,
    paddingTop: 16,
    paddingBottom: 20,
  },
});
