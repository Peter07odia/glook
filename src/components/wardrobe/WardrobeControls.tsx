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

import { WARDROBE_FILTERS } from '../../constants/wardrobeCategories';
import { wardrobePalette } from '../../constants/wardrobePalette';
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
  const [searchOpen, setSearchOpen] = useState(false);
  const activeSort = SORT_OPTIONS.find(option => option.value === sort) || SORT_OPTIONS[0];

  // Closing the collapsed search also clears the query so the grid is never
  // filtered by a term the user can no longer see.
  const closeSearch = () => {
    setSearchOpen(false);
    if (query.length > 0) {
      onQueryChange('');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          {selecting ? <Text style={styles.eyebrow}>ORGANIZE</Text> : null}
          <Text style={styles.title}>{selecting ? 'Select items' : 'My Wardrobe'}</Text>
        </View>

        {selecting ? (
          <TouchableOpacity
            style={styles.headerTextButton}
            onPress={onCancelSelection}
            accessibilityRole="button"
            accessibilityLabel="Cancel wardrobe selection"
          >
            <X size={18} color={wardrobePalette.ink} />
            <Text style={styles.headerTextButtonLabel}>Cancel</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.addButton}
            onPress={onAddItem}
            accessibilityRole="button"
            accessibilityLabel="Add item"
          >
            <Plus size={18} color={wardrobePalette.white} strokeWidth={2.5} />
            <Text style={styles.addButtonLabel}>Add</Text>
          </TouchableOpacity>
        )}
      </View>

      {searchOpen ? (
        <View style={styles.searchBox}>
          <Search size={18} color={wardrobePalette.subtle} />
          <TextInput
            value={query}
            onChangeText={onQueryChange}
            placeholder="Search item, color, brand, or style"
            placeholderTextColor={wardrobePalette.subtle}
            style={styles.searchInput}
            returnKeyType="search"
            autoFocus
            accessibilityLabel="Search wardrobe"
          />
          <TouchableOpacity
            onPress={closeSearch}
            style={styles.searchCancel}
            accessibilityRole="button"
            accessibilityLabel="Close wardrobe search"
          >
            <X size={18} color={wardrobePalette.ink} />
          </TouchableOpacity>
        </View>
      ) : (
        <>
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
            <View>
              <TouchableOpacity
                style={styles.toolbarButton}
                onPress={() => setSortOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`Sort wardrobe. Current sort: ${activeSort.label}`}
              >
                <Text style={styles.toolbarButtonLabel}>{activeSort.label}</Text>
                <ChevronDown size={15} color={wardrobePalette.ink} />
              </TouchableOpacity>
              <Text style={styles.pieceCount}>{totalCount} pieces</Text>
            </View>

            <View style={styles.toolbarRight}>
              <TouchableOpacity
                style={styles.filterButton}
                onPress={() => setSearchOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Search wardrobe"
              >
                <Search size={18} color={wardrobePalette.ink} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.filterButton}
                onPress={onOpenFilters}
                accessibilityRole="button"
                accessibilityLabel="Open wardrobe filters"
              >
                <SlidersHorizontal size={18} color={wardrobePalette.ink} />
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
        </>
      )}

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
                {sort === option.value ? <Check size={18} color={wardrobePalette.ink} /> : null}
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
    backgroundColor: wardrobePalette.canvas,
    borderBottomColor: wardrobePalette.border,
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
    color: wardrobePalette.subtle,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: 3,
  },
  title: {
    color: wardrobePalette.ink,
    fontSize: 29,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.ink,
    borderRadius: 22,
    flexDirection: 'row',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  addButtonLabel: { color: wardrobePalette.white, fontSize: 14, fontWeight: '700' },
  headerTextButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 8,
  },
  headerTextButtonLabel: { color: wardrobePalette.ink, fontSize: 14, fontWeight: '700' },
  searchBox: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.white,
    borderColor: wardrobePalette.border,
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: 16,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  searchInput: { color: wardrobePalette.ink, flex: 1, fontSize: 15, paddingHorizontal: 10, paddingVertical: 10 },
  searchCancel: { alignItems: 'center', height: 44, justifyContent: 'center', width: 36 },
  pieceCount: {
    color: wardrobePalette.subtle,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    marginTop: -10,
  },
  categoryRow: { gap: 8, paddingHorizontal: 20, paddingTop: 13 },
  categoryChip: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.surfaceMuted,
    borderRadius: 18,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 14,
  },
  categoryChipActive: { backgroundColor: wardrobePalette.ink },
  categoryLabel: { color: wardrobePalette.muted, fontSize: 13, fontWeight: '600' },
  categoryLabelActive: { color: wardrobePalette.white },
  toolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  toolbarButton: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 44 },
  toolbarButtonLabel: { color: wardrobePalette.ink, fontSize: 13, fontWeight: '700' },
  toolbarRight: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  filterButton: { alignItems: 'center', height: 44, justifyContent: 'center', position: 'relative', width: 44 },
  filterBadge: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.ink,
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    position: 'absolute',
    right: 1,
    top: 2,
    minWidth: 18,
  },
  filterBadgeText: { color: wardrobePalette.white, fontSize: 10, fontWeight: '800' },
  selectButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 7 },
  selectButtonLabel: { color: wardrobePalette.ink, fontSize: 13, fontWeight: '800' },
  modalBackdrop: { backgroundColor: wardrobePalette.backdropSoft, flex: 1, justifyContent: 'flex-end' },
  sortSheet: {
    backgroundColor: wardrobePalette.canvas,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 28,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  sortTitle: { color: wardrobePalette.ink, fontSize: 19, fontWeight: '700', marginBottom: 8 },
  sortOption: {
    alignItems: 'center',
    borderBottomColor: wardrobePalette.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
  },
  sortOptionLabel: { color: wardrobePalette.ink, fontSize: 15, fontWeight: '600' },
});
