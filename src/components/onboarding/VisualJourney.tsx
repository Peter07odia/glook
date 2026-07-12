import React, { useCallback, useState } from 'react';
import { FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import OnboardingLayout, { onboardingTheme } from './OnboardingLayout';
import { onboardingStyles, type OnboardingStyle } from './styleCatalog';

interface VisualJourneyProps {
  gender: string;
  initialSelectedStyles?: string[];
  onStylesSelect: (styles: string[]) => void;
  onBack?: () => void;
  onSkip?: () => void;
  submitLabel?: string;
}

export default function VisualJourney({
  gender,
  initialSelectedStyles,
  onStylesSelect,
  onBack,
  onSkip,
  submitLabel = 'Continue',
}: VisualJourneyProps) {
  const [selectedStyles, setSelectedStyles] = useState<string[]>(initialSelectedStyles ?? []);

  const canContinue = selectedStyles.length > 0;

  const toggleStyle = useCallback((styleId: string) => {
    setSelectedStyles((current) =>
      current.includes(styleId)
        ? current.filter((id) => id !== styleId)
        : [...current, styleId]
    );
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: OnboardingStyle }) => {
      const isSelected = selectedStyles.includes(item.id);

      return (
        <TouchableOpacity
          style={[styles.card, isSelected && styles.cardSelected]}
          onPress={() => toggleStyle(item.id)}
          activeOpacity={0.85}
        >
          <Image
            source={gender === 'male' ? item.maleImage : item.femaleImage}
            style={styles.image}
            resizeMode="cover"
          />
          <View style={styles.cardBody}>
            <Text style={[styles.cardLabel, isSelected && styles.cardLabelSelected]}>
              {item.label}
            </Text>
            <Text style={styles.cardDescription}>{item.description}</Text>
          </View>
        </TouchableOpacity>
      );
    },
    [gender, selectedStyles, toggleStyle]
  );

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
      subtitle="Pick as many directions as you want reflected in your recommendations."
      onBack={onBack}
      onSkip={onSkip}
      footer={footer}
    >
      <FlatList
        data={onboardingStyles}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        extraData={selectedStyles}
        numColumns={2}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews
      />
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 12,
  },
  columnWrapper: {
    justifyContent: 'space-between',
  },
  card: {
    width: '48%',
    borderWidth: 1,
    borderColor: onboardingTheme.border,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: onboardingTheme.surface,
    marginBottom: 14,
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
