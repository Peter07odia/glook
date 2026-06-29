import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import OnboardingLayout, { onboardingTheme } from './OnboardingLayout';
import { getIntroSignalCopy, IntroSignal } from '../../lib/entryBrand';

interface GenderSelectionProps {
  initialValue?: string;
  introSignal?: IntroSignal;
  onGenderSelect: (gender: 'male' | 'female' | 'other') => void;
  onBack?: () => void;
  onSkip?: () => void;
  submitLabel?: string;
  autoSubmitOnSelect?: boolean;
}

const genderOptions: Array<{
  id: 'male' | 'female' | 'other';
  label: string;
  description: string;
}> = [
  {
    id: 'male',
    label: 'Male',
    description: 'Menswear recommendations and sizing.',
  },
  {
    id: 'female',
    label: 'Female',
    description: 'Womenswear recommendations and sizing.',
  },
  {
    id: 'other',
    label: 'Other',
    description: 'A broader mix across categories.',
  },
];

export default function GenderSelection({
  initialValue,
  introSignal,
  onGenderSelect,
  onSkip,
  submitLabel = 'Continue',
  autoSubmitOnSelect = true,
}: GenderSelectionProps) {
  const [selectedGender, setSelectedGender] = useState<'male' | 'female' | 'other' | null>(
    initialValue === 'male' || initialValue === 'female' || initialValue === 'other'
      ? initialValue
      : null
  );
  const introCopy = getIntroSignalCopy(introSignal);

  const handleSelect = (genderId: 'male' | 'female' | 'other') => {
    setSelectedGender(genderId);

    if (autoSubmitOnSelect) {
      setTimeout(() => {
        onGenderSelect(genderId);
      }, 120);
    }
  };

  const footer = autoSubmitOnSelect ? undefined : (
    <TouchableOpacity
      style={[styles.primaryButton, !selectedGender && styles.primaryButtonDisabled]}
      onPress={() => selectedGender && onGenderSelect(selectedGender)}
      disabled={!selectedGender}
      activeOpacity={0.85}
    >
      <Text style={[styles.primaryButtonText, !selectedGender && styles.primaryButtonTextDisabled]}>
        {submitLabel}
      </Text>
    </TouchableOpacity>
  );

  return (
    <OnboardingLayout
      step={1}
      title="Who are we styling for?"
      subtitle={introCopy.onboardingSubtitle}
      onSkip={onSkip}
      footer={footer}
      contentStyle={styles.content}
    >
      <View style={styles.options}>
        {genderOptions.map((option) => {
          const isSelected = selectedGender === option.id;

          return (
            <TouchableOpacity
              key={option.id}
              style={[styles.optionCard, isSelected && styles.optionCardSelected]}
              onPress={() => handleSelect(option.id)}
              activeOpacity={0.85}
            >
              <Text style={[styles.optionLabel, isSelected && styles.optionLabelSelected]}>
                {option.label}
              </Text>
              <Text style={styles.optionDescription}>{option.description}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  content: {
    justifyContent: 'center',
  },
  options: {
    gap: 12,
  },
  optionCard: {
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 18,
    backgroundColor: onboardingTheme.surface,
  },
  optionCardSelected: {
    borderColor: onboardingTheme.accent,
    backgroundColor: onboardingTheme.surfaceMuted,
  },
  optionLabel: {
    color: onboardingTheme.text,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 4,
  },
  optionLabelSelected: {
    color: onboardingTheme.accent,
  },
  optionDescription: {
    color: onboardingTheme.muted,
    fontSize: 14,
    lineHeight: 20,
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
