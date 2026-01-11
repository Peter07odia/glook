import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { ChevronLeft, Check } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';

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

const FIT_OPTIONS: Array<{
  id: FitPreference;
  label: string;
  description: string;
}> = [
  { id: 'tight', label: 'Tight', description: 'Close to the body' },
  { id: 'regular', label: 'Regular', description: 'Classic everyday fit' },
  { id: 'relaxed', label: 'Relaxed', description: 'Extra room to move' },
  { id: 'oversized', label: 'Oversized', description: 'Loose and layered' },
];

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
      style={[styles.optionChip, selected && styles.optionChipSelected]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
        {value}
      </Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            {onBack ? (
              <TouchableOpacity style={styles.iconButton} onPress={onBack}>
                <ChevronLeft size={24} color="#6B7280" />
              </TouchableOpacity>
            ) : (
              <View style={styles.headerSpacer} />
            )}
            <Text style={styles.title}>Find Your Fit</Text>
            {onSkip ? (
              <TouchableOpacity style={styles.skipButton} onPress={onSkip}>
                <Text style={styles.skipButtonText}>Skip</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.headerSpacer} />
            )}
          </View>

          <Text style={styles.subtitle}>
            Choose your sizes so we can tailor recommendations.
          </Text>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Top Size</Text>
            <View style={styles.optionGrid}>
              {TOP_SIZES.map((size) =>
                renderChip(size, tops === size, () => setTops(size))
              )}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Bottom Size</Text>
            <View style={styles.optionGrid}>
              {bottomOptions.map((size) =>
                renderChip(size, bottoms === size, () => setBottoms(size))
              )}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Shoe Size</Text>
            <View style={styles.optionGrid}>
              {shoeOptions.map((size) =>
                renderChip(size, shoes === size, () => setShoes(size))
              )}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Fit Preference</Text>
            <View style={styles.fitList}>
              {FIT_OPTIONS.map((option) => {
                const isSelected = fitPreference === option.id;
                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[styles.fitCard, isSelected && styles.fitCardSelected]}
                    onPress={() => setFitPreference(option.id)}
                    activeOpacity={0.85}
                  >
                    <View>
                      <Text
                        style={[
                          styles.fitLabel,
                          isSelected && styles.fitLabelSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                      <Text style={styles.fitDescription}>{option.description}</Text>
                    </View>
                    {isSelected && (
                      <View style={styles.checkBadge}>
                        <Check size={16} color="#FFFFFF" />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {gender === 'female' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Optional Measurements</Text>
              <Text style={styles.sectionHint}>Add in inches if you want.</Text>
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
          )}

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
                <View style={[styles.progressFill, { width: '40%' }]} />
              </View>
              <Text style={styles.progressText}>Step 2 of 5</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 40,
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
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 12,
  },
  sectionHint: {
    fontSize: 13,
    color: '#9CA3AF',
    marginBottom: 12,
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  optionChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  optionChipSelected: {
    backgroundColor: '#F5F0FF',
    borderColor: '#7928CA',
  },
  optionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
  },
  optionTextSelected: {
    color: '#7928CA',
  },
  fitList: {
    gap: 12,
  },
  fitCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fitCardSelected: {
    borderColor: '#7928CA',
    backgroundColor: '#F5F0FF',
  },
  fitLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 4,
  },
  fitLabelSelected: {
    color: '#7928CA',
  },
  fitDescription: {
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
  inputRow: {
    flexDirection: 'row',
    gap: 12,
  },
  inputGroup: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
  },
  bottomSection: {
    marginTop: 8,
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
