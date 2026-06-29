import React, { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import OnboardingLayout, { onboardingTheme } from './OnboardingLayout';

interface VisualJourneyProps {
  gender: string;
  initialSelectedStyles?: string[];
  onStylesSelect: (styles: string[]) => void;
  onBack?: () => void;
  onSkip?: () => void;
  submitLabel?: string;
}

const allStyleCategories = [
  {
    id: 'casual',
    label: 'Casual',
    description: 'Relaxed pieces for everyday wear.',
    maleImage: require('../../../assets/styles/casual-attire-male.png'),
    femaleImage: require('../../../assets/styles/casual-attire-female.png'),
    gender: 'both',
  },
  {
    id: 'professional',
    label: 'Professional',
    description: 'Clean, polished looks for work and events.',
    maleImage: require('../../../assets/styles/professional-portrait-male.png'),
    femaleImage: require('../../../assets/styles/professional-portrait-female.png'),
    gender: 'both',
  },
  {
    id: 'bohemian',
    label: 'Bohemian',
    description: 'Loose, expressive styling with texture.',
    maleImage: require('../../../assets/styles/bohemian-style-male.png'),
    femaleImage: require('../../../assets/styles/bohemian-style-female.png'),
    gender: 'both',
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    description: 'Simple lines and understated dressing.',
    maleImage: require('../../../assets/styles/minimalist-outfit-style-male.png'),
    femaleImage: require('../../../assets/styles/minimalist-fashion-style-female.png'),
    gender: 'both',
  },
  {
    id: 'vintage',
    label: 'Vintage',
    description: 'Classic references with a retro feel.',
    maleImage: require('../../../assets/styles/vintage-style-portrait-male.png'),
    femaleImage: require('../../../assets/styles/vintage-style-portrait-female.png'),
    gender: 'both',
  },
  {
    id: 'glamorous',
    label: 'Glamorous',
    description: 'Sharper, dressier, more statement-led looks.',
    maleImage: require('../../../assets/styles/glamorous-style-male.png'),
    femaleImage: require('../../../assets/styles/glamorous-style-portrait-female.png'),
    gender: 'both',
  },
  {
    id: 'athleisure',
    label: 'Athleisure',
    description: 'Sport-inspired styling with clean basics.',
    maleImage: require('../../../assets/styles/athleisure-male.png'),
    femaleImage: require('../../../assets/styles/athleisure-female.png'),
    gender: 'both',
  },
  {
    id: 'streetwear',
    label: 'Streetwear',
    description: 'Relaxed, trend-led layers and silhouettes.',
    maleImage: require('../../../assets/styles/streetwear-style-portrait-male.png'),
    femaleImage: require('../../../assets/styles/streetwear-style-portrait-female.png'),
    gender: 'both',
  },
];

type StyleCategory = (typeof allStyleCategories)[number];

export default function VisualJourney({
  gender,
  initialSelectedStyles,
  onStylesSelect,
  onBack,
  onSkip,
  submitLabel = 'Continue',
}: VisualJourneyProps) {
  const [selectedStyles, setSelectedStyles] = useState<string[]>(initialSelectedStyles ?? []);

  const styleCategories = useMemo(
    () => allStyleCategories.filter((style) => style.gender === 'both' || style.gender === gender),
    [gender]
  );

  const canContinue = selectedStyles.length > 0;

  const toggleStyle = (styleId: string) => {
    setSelectedStyles((current) =>
      current.includes(styleId)
        ? current.filter((id) => id !== styleId)
        : [...current, styleId]
    );
  };

  const getImageForStyle = (style: StyleCategory) => {
    if (gender === 'male') {
      return style.maleImage;
    }

    return style.femaleImage;
  };

  const footer = (
    <View style={styles.footerContent}>
      <Text style={styles.footerText}>
        {selectedStyles.length === 0
          ? 'Select at least one style to continue.'
          : `${selectedStyles.length} style${selectedStyles.length === 1 ? '' : 's'} selected`}
      </Text>
      <TouchableOpacity
        style={[styles.primaryButton, !canContinue && styles.primaryButtonDisabled]}
        onPress={() => canContinue && onStylesSelect(selectedStyles)}
        disabled={!canContinue}
        activeOpacity={0.85}
      >
        <Text
          style={[styles.primaryButtonText, !canContinue && styles.primaryButtonTextDisabled]}
        >
          {submitLabel}
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <OnboardingLayout
      step={3}
      title="Choose your styles."
      subtitle="Everything is on one screen now. Pick as many directions as you want reflected in your recommendations."
      onBack={onBack}
      onSkip={onSkip}
      footer={footer}
    >
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.grid}>
          {styleCategories.map((style) => {
            const isSelected = selectedStyles.includes(style.id);

            return (
              <TouchableOpacity
                key={style.id}
                style={[styles.card, isSelected && styles.cardSelected]}
                onPress={() => toggleStyle(style.id)}
                activeOpacity={0.85}
              >
                <Image source={getImageForStyle(style)} style={styles.image} resizeMode="cover" />
                <View style={styles.cardBody}>
                  <Text style={[styles.cardLabel, isSelected && styles.cardLabelSelected]}>
                    {style.label}
                  </Text>
                  <Text style={styles.cardDescription}>{style.description}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 14,
  },
  card: {
    width: '48%',
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: onboardingTheme.surface,
  },
  cardSelected: {
    borderColor: onboardingTheme.accent,
    backgroundColor: onboardingTheme.surfaceMuted,
  },
  image: {
    width: '100%',
    height: 180,
  },
  cardBody: {
    padding: 14,
  },
  cardLabel: {
    color: onboardingTheme.text,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 6,
  },
  cardLabelSelected: {
    color: onboardingTheme.accent,
  },
  cardDescription: {
    color: onboardingTheme.muted,
    fontSize: 13,
    lineHeight: 18,
    minHeight: 54,
  },
  footerContent: {
    gap: 12,
  },
  footerText: {
    color: onboardingTheme.muted,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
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
