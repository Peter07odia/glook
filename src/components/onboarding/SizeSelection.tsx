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
type BottomSizeMode = 'us' | 'waist';
type FitScale = 'petite' | 'regular' | 'tall' | 'plus';

interface SizeSelectionProps {
  gender: 'male' | 'female' | 'other';
  initialValues?: {
    tops?: string;
    bottoms?: string;
    shoes?: string;
    fitPreference?: FitPreference;
    bottomSizeMode?: BottomSizeMode;
    fitScale?: FitScale;
    braBand?: string;
    braCup?: string;
  };
  onSubmit: (values: {
    tops: string;
    bottoms: string;
    shoes: string;
    fitPreference: FitPreference;
    bottomSizeMode?: BottomSizeMode;
    fitScale?: FitScale;
    braBand?: string;
    braCup?: string;
    bust?: string;
    waist?: string;
    hips?: string;
  }) => void;
  onBack?: () => void;
  onSkip?: () => void;
  submitLabel?: string;
}

const TOP_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const FEMALE_TOP_SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '1X', '2X', '3X', '4X'];
const BOTTOM_SIZES = ['24', '26', '28', '30', '32', '34', '36', '38'];
const FEMALE_US_BOTTOM_SIZES = ['00', '0', '2', '4', '6', '8', '10', '12', '14', '16', '18', '20', '22', '24'];
const FEMALE_WAIST_BOTTOM_SIZES = ['23', '24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36'];
const SHOE_SIZES = ['6', '7', '8', '9', '10', '11', '12', '13'];
const FEMALE_SHOE_SIZES = ['5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '12'];
const FIT_OPTIONS: FitPreference[] = ['tight', 'regular', 'relaxed', 'oversized'];
const FIT_SCALE_OPTIONS: FitScale[] = ['petite', 'regular', 'tall', 'plus'];
const BRA_BAND_OPTIONS = ['28', '30', '32', '34', '36', '38', '40', '42', '44', '46'];
const BRA_CUP_OPTIONS = ['AA', 'A', 'B', 'C', 'D', 'DD', 'DDD/F', 'G', 'H'];

const fitLabels: Record<FitPreference, string> = {
  tight: 'Tight',
  regular: 'Regular',
  relaxed: 'Relaxed',
  oversized: 'Oversized',
};

const fitScaleLabels: Record<FitScale, string> = {
  petite: 'Petite',
  regular: 'Regular',
  tall: 'Tall',
  plus: 'Plus',
};

export default function SizeSelection({
  gender,
  initialValues,
  onSubmit,
  onBack,
  onSkip,
  submitLabel = 'Continue',
}: SizeSelectionProps) {
  const [tops, setTops] = useState(initialValues?.tops ?? '');
  const [bottoms, setBottoms] = useState(initialValues?.bottoms ?? '');
  const [shoes, setShoes] = useState(initialValues?.shoes ?? '');
  const [fitPreference, setFitPreference] = useState<FitPreference | ''>(
    initialValues?.fitPreference ?? ''
  );
  const [bottomSizeMode, setBottomSizeMode] = useState<BottomSizeMode>(
    initialValues?.bottomSizeMode ?? 'us'
  );
  const [fitScale, setFitScale] = useState<FitScale | ''>(initialValues?.fitScale ?? '');
  const [braBand, setBraBand] = useState(initialValues?.braBand ?? '');
  const [braCup, setBraCup] = useState(initialValues?.braCup ?? '');
  const [bust, setBust] = useState('');
  const [waist, setWaist] = useState('');
  const [hips, setHips] = useState('');

  const topOptions = useMemo(
    () => (gender === 'female' ? FEMALE_TOP_SIZES : TOP_SIZES),
    [gender]
  );
  const bottomOptions = useMemo(
    () => {
      if (gender !== 'female') {
        return BOTTOM_SIZES;
      }

      return bottomSizeMode === 'waist' ? FEMALE_WAIST_BOTTOM_SIZES : FEMALE_US_BOTTOM_SIZES;
    },
    [bottomSizeMode, gender]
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
      bottomSizeMode: gender === 'female' ? bottomSizeMode : undefined,
      fitScale: gender === 'female' && fitScale ? fitScale : undefined,
      braBand: gender === 'female' ? braBand.trim() || undefined : undefined,
      braCup: gender === 'female' ? braCup || undefined : undefined,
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

  const renderChipRail = (
    label: string,
    options: string[],
    selected: string,
    onSelect: (value: string) => void,
    helper?: string,
  ) => (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      {helper ? <Text style={styles.groupHint}>{helper}</Text> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRail}
      >
        {options.map((value) => renderChip(value, selected === value, () => onSelect(value)))}
      </ScrollView>
    </View>
  );

  const footer = (
    <TouchableOpacity
      style={[styles.primaryButton, !canContinue && styles.primaryButtonDisabled]}
      onPress={handleContinue}
      disabled={!canContinue}
      activeOpacity={0.85}
    >
      <Text style={[styles.primaryButtonText, !canContinue && styles.primaryButtonTextDisabled]}>
        {submitLabel}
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
          {renderChipRail('Top size', topOptions, tops, setTops)}

          <View style={styles.group}>
            <View style={styles.groupHeaderRow}>
              <Text style={[styles.groupLabel, styles.groupHeaderRowLabel]}>Bottom size</Text>
              {gender === 'female' ? (
                <View style={styles.segmentedControl}>
                  {([
                    ['us', 'US'],
                    ['waist', 'Waist'],
                  ] as Array<[BottomSizeMode, string]>).map(([mode, label]) => (
                    <TouchableOpacity
                      key={mode}
                      style={[
                        styles.segmentButton,
                        bottomSizeMode === mode && styles.segmentButtonSelected,
                      ]}
                      onPress={() => {
                        setBottomSizeMode(mode);
                        setBottoms('');
                      }}
                      activeOpacity={0.82}
                    >
                      <Text
                        style={[
                          styles.segmentButtonText,
                          bottomSizeMode === mode && styles.segmentButtonTextSelected,
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRail}
            >
              {bottomOptions.map((size) =>
                renderChip(size, bottoms === size, () => setBottoms(size))
              )}
            </ScrollView>
          </View>

          {renderChipRail('Shoe size', shoeOptions, shoes, setShoes)}

          {renderChipRail(
            'Fit preference',
            FIT_OPTIONS.map((option) => fitLabels[option]),
            fitPreference ? fitLabels[fitPreference] : '',
            (label) => {
              const option = FIT_OPTIONS.find((item) => fitLabels[item] === label);
              if (option) setFitPreference(option);
            },
          )}

          {gender === 'female'
            ? renderChipRail(
                'Fit range',
                FIT_SCALE_OPTIONS.map((option) => fitScaleLabels[option]),
                fitScale ? fitScaleLabels[fitScale] : '',
                (label) => {
                  const option = FIT_SCALE_OPTIONS.find((item) => fitScaleLabels[item] === label);
                  if (option) setFitScale(option);
                },
                'Optional, but useful for petite, tall, and plus-size cuts.',
              )
            : null}

          {gender === 'female' ? (
            <>
              <View style={styles.group}>
                <Text style={styles.groupLabel}>Bra size</Text>
                <Text style={styles.groupHint}>Optional. Helps with tops, dresses, and swimwear.</Text>
                <View style={styles.braRailRow}>
                  <View style={styles.braRail}>
                    <Text style={styles.inputLabel}>Band</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipRailCompact}
                    >
                      {BRA_BAND_OPTIONS.map((size) =>
                        renderChip(size, braBand === size, () => setBraBand(size))
                      )}
                    </ScrollView>
                  </View>
                  <View style={styles.braRail}>
                    <Text style={styles.inputLabel}>Cup</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipRailCompact}
                    >
                      {BRA_CUP_OPTIONS.map((size) =>
                        renderChip(size, braCup === size, () => setBraCup(size))
                      )}
                    </ScrollView>
                  </View>
                </View>
              </View>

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
            </>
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
  groupHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  groupLabel: {
    color: onboardingTheme.text,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 12,
  },
  groupHeaderRowLabel: {
    marginBottom: 0,
  },
  groupHint: {
    color: onboardingTheme.muted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  chipRail: {
    flexDirection: 'row',
    gap: 10,
    paddingRight: 24,
  },
  chipRailCompact: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 18,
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
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    backgroundColor: onboardingTheme.surface,
    borderWidth: 1,
    borderColor: onboardingTheme.border,
  },
  segmentButton: {
    minWidth: 58,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
  },
  segmentButtonSelected: {
    backgroundColor: onboardingTheme.accent,
  },
  segmentButtonText: {
    color: onboardingTheme.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  segmentButtonTextSelected: {
    color: '#FFFFFF',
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
  braRailRow: {
    gap: 14,
  },
  braRail: {
    gap: 8,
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
