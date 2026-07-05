import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Check,
  ChevronDown,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';

import { colors } from '../../constants/colors';
import { WARDROBE_FILTERS } from '../../constants/wardrobeCategories';
import type { WardrobeSort } from '../../features/wardrobe/wardrobeLibrary';

export interface WardrobeControlsProps {
  totalCount: number;
  query: string;
  category: string;
  activeFilterCount: number;
  sort: WardrobeSort;
  selecting: boolean;
  allVisibleSelected: boolean;
  onQueryChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onSortChange: (value: WardrobeSort) => void;
  onOpenFilters: () => void;
  onAddItem: () => void;
  onStartSelection: () => void;
  onCancelSelection: () => void;
  onToggleSelectAll: () => void;
}

const SORT_OPTIONS: Array<{ value: WardrobeSort; label: string }> = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'a-z', label: 'A–Z' },
];

export function WardrobeControls({
  totalCount,
  query,
  category,
  activeFilterCount,
  sort,
  selecting,
  allVisibleSelected,
  onQueryChange,
  onCategoryChange,
  onSortChange,
  onOpenFilters,
  onAddItem,
  onStartSelection,
  onCancelSelection,
  onToggleSelectAll,
}: WardrobeControlsProps) {
  const [sortOpen, setSortOpen] = useState(false);
  const activeSort = SORT_OPTIONS.find(option => option.value === sort) || SORT_OPTIONS[0];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.eyebrow}>{selecting ? 'ORGANIZE' : `${totalCount} PIECES`}</Text>
          <Text style={styles.title}>{selecting ? 'Select items' : 'My Wardrobe'}</Text>
        </View>

        {selecting ? (
          <TouchableOpacity
            style={styles.headerTextButton}
            onPress={onCancelSelection}
            accessibilityRole="button"
            accessibilityLabel="Cancel wardrobe selection"
          >
            <X size={18} color={colors.text.primary} />
            <Text style={styles.headerTextButtonLabel}>Cancel</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.addButton}
            onPress={onAddItem}
            accessibilityRole="button"
            accessibilityLabel="Add item"
          >
            <Plus size={18} color={colors.white} strokeWidth={2.5} />
            <Text style={styles.addButtonLabel}>Add</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.searchBox}>
        <Search size={18} color={colors.text.tertiary} />
        <TextInput
          value={query}
          onChangeText={onQueryChange}
          placeholder="Search item, color, brand, or style"
          placeholderTextColor={colors.text.tertiary}
          style={styles.searchInput}
          returnKeyType="search"
          accessibilityLabel="Search wardrobe"
        />
        {query.length > 0 ? (
          <TouchableOpacity
            onPress={() => onQueryChange('')}
            style={styles.clearSearch}
            accessibilityRole="button"
            accessibilityLabel="Clear wardrobe search"
          >
            <X size={15} color={colors.text.secondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryRow}
      >
        {WARDROBE_FILTERS.map(option => {
          const active = category === option.id;
          return (
            <TouchableOpacity
              key={option.id}
              onPress={() => onCategoryChange(option.id)}
              style={[styles.categoryChip, active && styles.categoryChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Show ${option.label}`}
            >
              <Text style={[styles.categoryLabel, active && styles.categoryLabelActive]}>
                {option.label === 'All Items' ? 'All' : option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.toolbar}>
        <TouchableOpacity
          style={styles.toolbarButton}
          onPress={() => setSortOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Sort wardrobe. Current sort: ${activeSort.label}`}
        >
          <Text style={styles.toolbarButtonLabel}>{activeSort.label}</Text>
          <ChevronDown size={15} color={colors.text.secondary} />
        </TouchableOpacity>

        <View style={styles.toolbarRight}>
          <TouchableOpacity
            style={styles.filterButton}
            onPress={onOpenFilters}
            accessibilityRole="button"
            accessibilityLabel="Open wardrobe filters"
          >
            <SlidersHorizontal size={18} color={colors.text.primary} />
            {activeFilterCount > 0 ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>

          {selecting ? (
            <TouchableOpacity
              style={styles.selectButton}
              onPress={onToggleSelectAll}
              accessibilityRole="button"
              accessibilityLabel={allVisibleSelected ? 'Deselect all visible items' : 'Select all visible items'}
            >
              <Text style={styles.selectButtonLabel}>
                {allVisibleSelected ? 'Deselect All' : 'Select All'}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.selectButton}
              onPress={onStartSelection}
              accessibilityRole="button"
              accessibilityLabel="Select wardrobe items"
            >
              <Text style={styles.selectButtonLabel}>Select</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <Modal visible={sortOpen} transparent animationType="fade" onRequestClose={() => setSortOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSortOpen(false)}>
          <Pressable style={styles.sortSheet} onPress={event => event.stopPropagation()}>
            <Text style={styles.sortTitle}>Sort wardrobe</Text>
            {SORT_OPTIONS.map(option => (
              <TouchableOpacity
                key={option.value}
                style={styles.sortOption}
                onPress={() => {
                  onSortChange(option.value);
                  setSortOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: sort === option.value }}
              >
                <Text style={styles.sortOptionLabel}>{option.label}</Text>
                {sort === option.value ? <Check size={18} color={colors.text.primary} /> : null}
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FCFBF9',
    borderBottomColor: '#EAE5DF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 10,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  eyebrow: {
    color: '#8A817B',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: 3,
  },
  title: {
    color: '#1F1B18',
    fontSize: 29,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: '#1F1B18',
    borderRadius: 22,
    flexDirection: 'row',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  addButtonLabel: { color: colors.white, fontSize: 14, fontWeight: '700' },
  headerTextButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 8,
  },
  headerTextButtonLabel: { color: colors.text.primary, fontSize: 14, fontWeight: '700' },
  searchBox: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: '#E7E1DB',
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: 16,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  searchInput: { color: colors.text.primary, flex: 1, fontSize: 15, paddingHorizontal: 10, paddingVertical: 10 },
  clearSearch: { alignItems: 'center', height: 44, justifyContent: 'center', width: 32 },
  categoryRow: { gap: 8, paddingHorizontal: 20, paddingTop: 13 },
  categoryChip: {
    alignItems: 'center',
    backgroundColor: '#F0ECE8',
    borderRadius: 18,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 14,
  },
  categoryChipActive: { backgroundColor: '#1F1B18' },
  categoryLabel: { color: '#716A65', fontSize: 13, fontWeight: '600' },
  categoryLabelActive: { color: colors.white },
  toolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  toolbarButton: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 44 },
  toolbarButtonLabel: { color: colors.text.secondary, fontSize: 13, fontWeight: '600' },
  toolbarRight: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  filterButton: { alignItems: 'center', height: 44, justifyContent: 'center', position: 'relative', width: 44 },
  filterBadge: {
    alignItems: 'center',
    backgroundColor: '#A45C40',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    position: 'absolute',
    right: 1,
    top: 2,
    minWidth: 18,
  },
  filterBadgeText: { color: colors.white, fontSize: 10, fontWeight: '800' },
  selectButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 7 },
  selectButtonLabel: { color: '#7E3E28', fontSize: 13, fontWeight: '800' },
  modalBackdrop: { backgroundColor: 'rgba(20, 17, 15, 0.35)', flex: 1, justifyContent: 'flex-end' },
  sortSheet: {
    backgroundColor: '#FCFBF9',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 28,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  sortTitle: { color: '#1F1B18', fontSize: 19, fontWeight: '700', marginBottom: 8 },
  sortOption: {
    alignItems: 'center',
    borderBottomColor: '#EAE5DF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
  },
  sortOptionLabel: { color: colors.text.primary, fontSize: 15, fontWeight: '600' },
});
