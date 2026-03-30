import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import OnboardingLayout, { onboardingTheme } from './OnboardingLayout';

type FitPreference = 'tight' | 'regular' | 'relaxed' | 'oversized';

interface SizeSelectionProps {
  gender: 'male' | 'female' | 'other';
  initialValues?: {
    tops?: string;
    bottoms?: string;
    shoes?: string;
    fitPreference?: FitPreference;
  };
  onSubmit: (values: {
    tops: string;
    bottoms: string;
    shoes: string;
    fitPreference: FitPreference;
    bust?: string;
    waist?: string;
    hips?: string;
  }) => void;
  onBack?: () => void;
  onSkip?: () => void;
}

const TOP_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const BOTTOM_SIZES = ['24', '26', '28', '30', '32', '34', '36', '38'];
const FEMALE_BOTTOM_SIZES = ['0', '2', '4', '6', '8', '10', '12', '14'];
const SHOE_SIZES = ['6', '7', '8', '9', '10', '11', '12', '13'];
const FEMALE_SHOE_SIZES = ['5', '6', '7', '8', '9', '10', '11'];
const FIT_OPTIONS: FitPreference[] = ['tight', 'regular', 'relaxed', 'oversized'];

const fitLabels: Record<FitPreference, string> = {
  tight: 'Tight',
  regular: 'Regular',
  relaxed: 'Relaxed',
  oversized: 'Oversized',
};

export default function SizeSelection({
  gender,
  initialValues,
  onSubmit,
  onBack,
  onSkip,
}: SizeSelectionProps) {
  const [tops, setTops] = useState(initialValues?.tops ?? '');
  const [bottoms, setBottoms] = useState(initialValues?.bottoms ?? '');
  const [shoes, setShoes] = useState(initialValues?.shoes ?? '');
  const [fitPreference, setFitPreference] = useState<FitPreference | ''>(
    initialValues?.fitPreference ?? ''
  );
  const [bust, setBust] = useState('');
  const [waist, setWaist] = useState('');
  const [hips, setHips] = useState('');

  const bottomOptions = useMemo(
    () => (gender === 'female' ? FEMALE_BOTTOM_SIZES : BOTTOM_SIZES),
    [gender]
  );
  const shoeOptions = useMemo(
    () => (gender === 'female' ? FEMALE_SHOE_SIZES : SHOE_SIZES),
    [gender]
  );

  const canContinue = Boolean(tops && bottoms && shoes && fitPreference);

  const handleContinue = () => {
    if (!canContinue || !fitPreference) {
      return;
    }

    onSubmit({
      tops,
      bottoms,
      shoes,
      fitPreference,
      bust: bust.trim() || undefined,
      waist: waist.trim() || undefined,
      hips: hips.trim() || undefined,
    });
  };

  const renderChip = (value: string, selected: boolean, onPress: () => void) => (
    <TouchableOpacity
      key={value}
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{value}</Text>
    </TouchableOpacity>
  );

  const footer = (
    <TouchableOpacity
      style={[styles.primaryButton, !canContinue && styles.primaryButtonDisabled]}
      onPress={handleContinue}
      disabled={!canContinue}
      activeOpacity={0.85}
    >
      <Text style={[styles.primaryButtonText, !canContinue && styles.primaryButtonTextDisabled]}>
        Continue
      </Text>
    </TouchableOpacity>
  );

  return (
    <OnboardingLayout
      step={2}
      title="Add your fit details."
      subtitle="Keep this simple. We just need the basics to make sizing and silhouette suggestions more useful."
      onBack={onBack}
      onSkip={onSkip}
      footer={footer}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.group}>
            <Text style={styles.groupLabel}>Top size</Text>
            <View style={styles.chipGrid}>
              {TOP_SIZES.map((size) => renderChip(size, tops === size, () => setTops(size)))}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Bottom size</Text>
            <View style={styles.chipGrid}>
              {bottomOptions.map((size) =>
                renderChip(size, bottoms === size, () => setBottoms(size))
              )}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Shoe size</Text>
            <View style={styles.chipGrid}>
              {shoeOptions.map((size) => renderChip(size, shoes === size, () => setShoes(size)))}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Fit preference</Text>
            <View style={styles.chipGrid}>
              {FIT_OPTIONS.map((option) =>
                renderChip(
                  fitLabels[option],
                  fitPreference === option,
                  () => setFitPreference(option)
                )
              )}
            </View>
          </View>

          {gender === 'female' ? (
            <View style={styles.group}>
              <Text style={styles.groupLabel}>Optional measurements</Text>
              <Text style={styles.groupHint}>Add inches if you want more precise fit guidance.</Text>
              <View style={styles.inputRow}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Bust</Text>
                  <TextInput
                    style={styles.input}
                    value={bust}
                    onChangeText={setBust}
                    placeholder="32"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Waist</Text>
                  <TextInput
                    style={styles.input}
                    value={waist}
                    onChangeText={setWaist}
                    placeholder="26"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Hips</Text>
                  <TextInput
                    style={styles.input}
                    value={hips}
                    onChangeText={setHips}
                    placeholder="36"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="numeric"
                  />
                </View>
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 12,
  },
  group: {
    paddingBottom: 20,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: onboardingTheme.border,
  },
  groupLabel: {
    color: onboardingTheme.text,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 12,
  },
  groupHint: {
    color: onboardingTheme.muted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  chip: {
    minWidth: 52,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    backgroundColor: onboardingTheme.surface,
    alignItems: 'center',
  },
  chipSelected: {
    borderColor: onboardingTheme.accent,
    backgroundColor: onboardingTheme.surfaceMuted,
  },
  chipText: {
    color: onboardingTheme.muted,
    fontSize: 14,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: onboardingTheme.accent,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
  },
  inputGroup: {
    flex: 1,
  },
  inputLabel: {
    color: onboardingTheme.muted,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: onboardingTheme.text,
    fontSize: 15,
    textAlign: 'center',
    backgroundColor: onboardingTheme.surface,
  },
  primaryButton: {
    backgroundColor: onboardingTheme.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryButtonDisabled: {
    backgroundColor: onboardingTheme.border,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  primaryButtonTextDisabled: {
    color: onboardingTheme.muted,
  },
});
