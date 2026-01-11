import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
} from 'react-native';
import { ChevronLeft, Check } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';

interface BudgetSelectionProps {
  initialValue?: string;
  onSubmit: (budgetRange: string) => void;
  onBack?: () => void;
  onSkip?: () => void;
}

const BUDGET_OPTIONS = [
  {
    id: 'under-50',
    label: 'Budget Friendly',
    range: 'Under $50',
    description: 'Everyday finds without the splurge',
  },
  {
    id: '50-100',
    label: 'Smart Spend',
    range: '$50-$100',
    description: 'Quality pieces in the mid range',
  },
  {
    id: '100-200',
    label: 'Investing',
    range: '$100-$200',
    description: 'Statement items and premium basics',
  },
  {
    id: '200-plus',
    label: 'Luxury',
    range: '$200+',
    description: 'Designer and high end staples',
  },
];

export default function BudgetSelection({
  initialValue,
  onSubmit,
  onBack,
  onSkip,
}: BudgetSelectionProps) {
  const [selectedRange, setSelectedRange] = useState(initialValue ?? '');
  const canContinue = Boolean(selectedRange);

  const handleContinue = () => {
    if (selectedRange) {
      onSubmit(selectedRange);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.header}>
          {onBack ? (
            <TouchableOpacity style={styles.iconButton} onPress={onBack}>
              <ChevronLeft size={24} color="#6B7280" />
            </TouchableOpacity>
          ) : (
            <View style={styles.headerSpacer} />
          )}
          <Text style={styles.title}>Set Your Budget</Text>
          {onSkip ? (
            <TouchableOpacity style={styles.skipButton} onPress={onSkip}>
              <Text style={styles.skipButtonText}>Skip</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.headerSpacer} />
          )}
        </View>

        <Text style={styles.subtitle}>
          Pick a range so we can tailor recommendations to your comfort zone.
        </Text>

        <ScrollView contentContainerStyle={styles.optionsContainer}>
          {BUDGET_OPTIONS.map((option) => {
            const isSelected = selectedRange === option.range;
            return (
              <TouchableOpacity
                key={option.id}
                style={[styles.optionCard, isSelected && styles.optionCardSelected]}
                onPress={() => setSelectedRange(option.range)}
                activeOpacity={0.85}
              >
                <View>
                  <Text
                    style={[styles.optionLabel, isSelected && styles.optionLabelSelected]}
                  >
                    {option.label}
                  </Text>
                  <Text style={styles.optionRange}>{option.range}</Text>
                  <Text style={styles.optionDescription}>{option.description}</Text>
                </View>
                {isSelected && (
                  <View style={styles.checkBadge}>
                    <Check size={16} color="#FFFFFF" />
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.bottomSection}>
          <TouchableOpacity
            style={[styles.continueButton, !canContinue && styles.buttonDisabled]}
            onPress={handleContinue}
            disabled={!canContinue}
          >
            <LinearGradient
              colors={
                canContinue ? ['#7928CA', '#FF0080'] : ['#E5E7EB', '#E5E7EB']
              }
              style={styles.continueGradient}
            >
              <Text
                style={[
                  styles.continueText,
                  !canContinue && styles.continueTextDisabled,
                ]}
              >
                Continue
              </Text>
            </LinearGradient>
          </TouchableOpacity>

          <View style={styles.progressContainer}>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: '80%' }]} />
            </View>
            <Text style={styles.progressText}>Step 4 of 5</Text>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerSpacer: {
    width: 40,
  },
  iconButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 26,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  skipButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
  },
  skipButtonText: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 15,
    color: '#6B7280',
    marginBottom: 24,
  },
  optionsContainer: {
    gap: 14,
    paddingBottom: 20,
  },
  optionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optionCardSelected: {
    borderColor: '#7928CA',
    backgroundColor: '#F5F0FF',
  },
  optionLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 6,
  },
  optionLabelSelected: {
    color: '#7928CA',
  },
  optionRange: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 4,
  },
  optionDescription: {
    fontSize: 13,
    color: '#6B7280',
  },
  checkBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#7928CA',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomSection: {
    marginTop: 'auto',
  },
  continueButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  continueGradient: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  continueText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  continueTextDisabled: {
    color: '#9CA3AF',
  },
  progressContainer: {
    marginTop: 20,
    alignItems: 'center',
  },
  progressBar: {
    width: '100%',
    height: 6,
    backgroundColor: '#E5E7EB',
    borderRadius: 3,
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#7928CA',
    borderRadius: 3,
  },
  progressText: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '600',
  },
});
