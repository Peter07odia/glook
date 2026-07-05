import React, { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Check, Heart, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../../constants/colors';
import {
  createEmptyWardrobeFilters,
  type WardrobeFilterOptions,
  type WardrobeFilters,
} from '../../features/wardrobe/wardrobeLibrary';

export interface WardrobeFilterSheetProps {
  visible: boolean;
  applied: WardrobeFilters;
  available: WardrobeFilterOptions;
  onClose: () => void;
  onApply: (filters: WardrobeFilters) => void;
}

const cloneFilters = (filters: WardrobeFilters): WardrobeFilters => ({
  categories: [...filters.categories],
  colors: [...filters.colors],
  brands: [...filters.brands],
  favoritesOnly: filters.favoritesOnly,
  seasons: [...filters.seasons],
  occasions: [...filters.occasions],
});

const titleCase = (value: string): string => value
  .split(/[-_\s]+/)
  .filter(Boolean)
  .map(part => part.charAt(0).toUpperCase() + part.slice(1))
  .join(' ');

function FilterGroup({
  title,
  values,
  selected,
  onToggle,
}: {
  title: string;
  values: string[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  if (values.length === 0) return null;

  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.optionWrap}>
        {values.map(value => {
          const active = selected.includes(value);
          return (
            <TouchableOpacity
              key={value}
              style={[styles.optionChip, active && styles.optionChipActive]}
              onPress={() => onToggle(value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${title}: ${titleCase(value)}`}
            >
              {active ? <Check size={13} color={colors.white} strokeWidth={3} /> : null}
              <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>
                {titleCase(value)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export function WardrobeFilterSheet({
  visible,
  applied,
  available,
  onClose,
  onApply,
}: WardrobeFilterSheetProps) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<WardrobeFilters>(() => cloneFilters(applied));

  useEffect(() => {
    if (visible) setDraft(cloneFilters(applied));
  }, [applied, visible]);

  const toggleArrayValue = (
    key: 'categories' | 'colors' | 'brands' | 'seasons' | 'occasions',
    value: string,
  ) => {
    setDraft(current => {
      const selected = current[key];
      return {
        ...current,
        [key]: selected.includes(value)
          ? selected.filter(entry => entry !== value)
          : [...selected, value],
      };
    });
  };

  const apply = () => {
    onApply(draft);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}> 
          <View style={styles.header}>
            <View>
              <Text style={styles.eyebrow}>REFINE THE RAIL</Text>
              <Text style={styles.title}>Filter wardrobe</Text>
            </View>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close wardrobe filters without applying"
            >
              <X size={20} color={colors.text.primary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            <View style={styles.group}>
              <Text style={styles.groupTitle}>Favorites</Text>
              <TouchableOpacity
                style={[styles.favoriteOption, draft.favoritesOnly && styles.favoriteOptionActive]}
                onPress={() => setDraft(current => ({
                  ...current,
                  favoritesOnly: !current.favoritesOnly,
                }))}
                accessibilityRole="button"
                accessibilityState={{ selected: draft.favoritesOnly }}
              >
                <Heart
                  size={17}
                  color={draft.favoritesOnly ? colors.white : '#A54946'}
                  fill={draft.favoritesOnly ? colors.white : 'transparent'}
                />
                <Text style={[
                  styles.favoriteOptionLabel,
                  draft.favoritesOnly && styles.favoriteOptionLabelActive,
                ]}>
                  Favorites only
                </Text>
              </TouchableOpacity>
            </View>

            <FilterGroup title="Category" values={available.categories} selected={draft.categories} onToggle={value => toggleArrayValue('categories', value)} />
            <FilterGroup title="Color" values={available.colors} selected={draft.colors} onToggle={value => toggleArrayValue('colors', value)} />
            <FilterGroup title="Brand" values={available.brands} selected={draft.brands} onToggle={value => toggleArrayValue('brands', value)} />
            <FilterGroup title="Season" values={available.seasons} selected={draft.seasons} onToggle={value => toggleArrayValue('seasons', value)} />
            <FilterGroup title="Occasion" values={available.occasions} selected={draft.occasions} onToggle={value => toggleArrayValue('occasions', value)} />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.clearButton}
              onPress={() => setDraft(createEmptyWardrobeFilters())}
              accessibilityRole="button"
              accessibilityLabel="Clear all detailed wardrobe filters"
            >
              <Text style={styles.clearButtonLabel}>Clear All</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.applyButton}
              onPress={apply}
              accessibilityRole="button"
              accessibilityLabel="Apply wardrobe filters"
            >
              <Text style={styles.applyButtonLabel}>Apply Filters</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(20, 17, 15, 0.42)', flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FCFBF9',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '88%',
    overflow: 'hidden',
  },
  header: {
    alignItems: 'center',
    borderBottomColor: '#EAE5DF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 17,
  },
  eyebrow: { color: '#8A817B', fontSize: 9, fontWeight: '800', letterSpacing: 1.3 },
  title: { color: '#1F1B18', fontSize: 22, fontWeight: '700', letterSpacing: -0.4, marginTop: 2 },
  closeButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  scroll: { flexGrow: 0 },
  scrollContent: { paddingBottom: 12, paddingHorizontal: 20 },
  group: { paddingTop: 19 },
  groupTitle: { color: '#514943', fontSize: 12, fontWeight: '800', letterSpacing: 0.5, marginBottom: 10, textTransform: 'uppercase' },
  optionWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: {
    alignItems: 'center',
    backgroundColor: '#F0ECE8',
    borderRadius: 17,
    flexDirection: 'row',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 13,
  },
  optionChipActive: { backgroundColor: '#1F1B18' },
  optionLabel: { color: '#6E6660', fontSize: 12, fontWeight: '600' },
  optionLabelActive: { color: colors.white },
  favoriteOption: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#F0E7E4',
    borderRadius: 17,
    flexDirection: 'row',
    gap: 7,
    minHeight: 38,
    paddingHorizontal: 14,
  },
  favoriteOptionActive: { backgroundColor: '#A54946' },
  favoriteOptionLabel: { color: '#81433F', fontSize: 12, fontWeight: '700' },
  favoriteOptionLabelActive: { color: colors.white },
  footer: {
    borderTopColor: '#EAE5DF',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  clearButton: { alignItems: 'center', borderColor: '#CDC5BE', borderRadius: 16, borderWidth: 1, flex: 1, minHeight: 48, justifyContent: 'center' },
  clearButtonLabel: { color: '#514943', fontSize: 14, fontWeight: '700' },
  applyButton: { alignItems: 'center', backgroundColor: '#1F1B18', borderRadius: 16, flex: 1.5, minHeight: 48, justifyContent: 'center' },
  applyButtonLabel: { color: colors.white, fontSize: 14, fontWeight: '800' },
});
