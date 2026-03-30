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
}: GenderSelectionProps) {
  const [selectedGender, setSelectedGender] = useState<string | null>(initialValue ?? null);
  const introCopy = getIntroSignalCopy(introSignal);

  const handleSelect = (genderId: 'male' | 'female' | 'other') => {
    setSelectedGender(genderId);

    setTimeout(() => {
      onGenderSelect(genderId);
    }, 120);
  };

  return (
    <OnboardingLayout
      step={1}
      title="Who are we styling for?"
      subtitle={introCopy.onboardingSubtitle}
      onSkip={onSkip}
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
});
