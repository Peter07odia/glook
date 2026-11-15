import React, { useState } from 'react';
import { haptics } from '../../lib/haptics';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  Check,
  Heart,
  Tags,
  Trash2,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WARDROBE_CATEGORY_OPTIONS } from '../../constants/wardrobeCategories';
import { wardrobePalette } from '../../constants/wardrobePalette';
import type { CategoryType } from '../../services/itemCategorizationService';

export type BulkFavoriteMode = 'favorite' | 'unfavorite' | 'mixed';

export interface WardrobeBulkActionsProps {
  selectedCount: number;
  favoriteMode: BulkFavoriteMode;
  busyAction: 'category' | 'favorite' | 'delete' | null;
  error: string | null;
  onMoveCategory: (category: CategoryType) => void;
  onSetFavorite: (value: boolean) => void;
  onDelete: () => void;
  onDismissError: () => void;
}

export function WardrobeBulkActions({
  selectedCount,
  favoriteMode,
  busyAction,
  error,
  onMoveCategory,
  onSetFavorite,
  onDelete,
  onDismissError,
}: WardrobeBulkActionsProps) {
  const insets = useSafeAreaInsets();
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [favoriteChoiceOpen, setFavoriteChoiceOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const disabled = busyAction !== null;
  const favoriteLabel = favoriteMode === 'unfavorite' ? 'Unfavorite' : 'Favorite';

  const handleFavoritePress = () => {
    haptics.tap();
    if (favoriteMode === 'mixed') {
      setFavoriteChoiceOpen(true);
      return;
    }
    onSetFavorite(favoriteMode === 'favorite');
  };

  if (selectedCount === 0) return null;

  return (
    <>
      <View style={[styles.host, { bottom: Math.max(insets.bottom, 8) + 66 }]} pointerEvents="box-none">
        {error ? (
          <View style={styles.errorBanner}>
            <AlertCircle size={16} color={wardrobePalette.danger} />
            <Text style={styles.errorText} numberOfLines={2}>{error}</Text>
            <TouchableOpacity
              onPress={onDismissError}
              accessibilityRole="button"
              accessibilityLabel="Dismiss wardrobe action error"
            >
              <X size={17} color={wardrobePalette.danger} />
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.bar}>
          <View style={styles.countBlock}>
            <Text style={styles.count}>{selectedCount}</Text>
            <Text style={styles.countLabel}>selected</Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.action}
              disabled={disabled}
              onPress={() => setCategoryOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Move Category"
            >
              <Tags size={18} color={wardrobePalette.white} />
              <Text style={styles.actionLabel}>Category</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.action}
              disabled={disabled}
              onPress={handleFavoritePress}
              accessibilityRole="button"
              accessibilityLabel={favoriteLabel}
            >
              <Heart size={18} color={wardrobePalette.white} fill={favoriteMode === 'unfavorite' ? wardrobePalette.white : 'transparent'} />
              <Text style={styles.actionLabel}>{favoriteLabel}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.action, styles.deleteAction]}
              disabled={disabled}
              onPress={() => setDeleteOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${selectedCount} selected items`}
            >
              {busyAction === 'delete' ? (
                <ActivityIndicator size="small" color={wardrobePalette.danger} />
              ) : (
                <Trash2 size={18} color={wardrobePalette.danger} />
              )}
              <Text style={[styles.actionLabel, styles.deleteLabel]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ActionSheet visible={categoryOpen} title="Move Category" onClose={() => setCategoryOpen(false)}>
        {WARDROBE_CATEGORY_OPTIONS.map(option => (
          <TouchableOpacity
            key={option.type}
            style={styles.sheetOption}
            onPress={() => {
              setCategoryOpen(false);
              onMoveCategory(option.type);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Move selected items to ${option.label}`}
          >
            <View>
              <Text style={styles.sheetOptionTitle}>{option.label}</Text>
              <Text style={styles.sheetOptionDescription}>{option.description}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </ActionSheet>

      <ActionSheet visible={favoriteChoiceOpen} title="Update favorites" onClose={() => setFavoriteChoiceOpen(false)}>
        <TouchableOpacity
          style={styles.sheetOption}
          onPress={() => {
            setFavoriteChoiceOpen(false);
            onSetFavorite(true);
          }}
        >
          <Text style={styles.sheetOptionTitle}>Favorite All</Text>
          <Text style={styles.sheetOptionDescription}>Mark every selected item as a favorite.</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sheetOption}
          onPress={() => {
            setFavoriteChoiceOpen(false);
            onSetFavorite(false);
          }}
        >
          <Text style={styles.sheetOptionTitle}>Unfavorite All</Text>
          <Text style={styles.sheetOptionDescription}>Remove favorite status from every selected item.</Text>
        </TouchableOpacity>
      </ActionSheet>

      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={() => setDeleteOpen(false)}>
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <View style={styles.dangerIcon}>
              <Trash2 size={24} color={wardrobePalette.danger} />
            </View>
            <Text style={styles.confirmTitle}>{`Remove ${selectedCount} items?`}</Text>
            <Text style={styles.confirmBody}>
              They will leave your wardrobe. Each shared catalog item will remain intact.
            </Text>
            <View style={styles.confirmActions}>
              <TouchableOpacity style={styles.cancelButton} onPress={() => setDeleteOpen(false)}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmDeleteButton}
                onPress={() => {
                  setDeleteOpen(false);
                  onDelete();
                }}
              >
                <Text style={styles.confirmDeleteText}>Remove Items</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function ActionSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          onPress={event => event.stopPropagation()}
        >
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <TouchableOpacity style={styles.sheetClose} onPress={onClose} accessibilityLabel={`Close ${title}`}>
              <X size={20} color={wardrobePalette.ink} />
            </TouchableOpacity>
          </View>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  host: { left: 14, position: 'absolute', right: 14, zIndex: 20 },
  errorBanner: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.dangerSurface,
    borderColor: wardrobePalette.dangerBorder,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  errorText: { color: wardrobePalette.dangerDark, flex: 1, fontSize: 11, fontWeight: '600' },
  bar: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.ink,
    borderRadius: 18,
    flexDirection: 'row',
    minHeight: 68,
    paddingHorizontal: 13,
    shadowColor: wardrobePalette.ink,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 10,
  },
  countBlock: { alignItems: 'center', borderRightColor: wardrobePalette.borderStrong, borderRightWidth: 1, minWidth: 52, paddingRight: 11 },
  count: { color: wardrobePalette.white, fontSize: 18, fontWeight: '800' },
  countLabel: { color: wardrobePalette.silver, fontSize: 8, fontWeight: '700', textTransform: 'uppercase' },
  actions: { flex: 1, flexDirection: 'row', justifyContent: 'space-around', paddingLeft: 6 },
  action: { alignItems: 'center', gap: 4, justifyContent: 'center', minHeight: 52, minWidth: 62 },
  actionLabel: { color: wardrobePalette.white, fontSize: 9, fontWeight: '700' },
  deleteAction: { borderLeftColor: wardrobePalette.borderStrong, borderLeftWidth: StyleSheet.hairlineWidth },
  deleteLabel: { color: wardrobePalette.danger },
  sheetBackdrop: { backgroundColor: wardrobePalette.backdropSoft, flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: wardrobePalette.canvas, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '82%', paddingHorizontal: 20, paddingTop: 16 },
  sheetHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 7 },
  sheetTitle: { color: wardrobePalette.ink, fontSize: 20, fontWeight: '700' },
  sheetClose: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  sheetOption: { borderBottomColor: wardrobePalette.border, borderBottomWidth: StyleSheet.hairlineWidth, justifyContent: 'center', minHeight: 62, paddingVertical: 9 },
  sheetOptionTitle: { color: wardrobePalette.ink, fontSize: 14, fontWeight: '700' },
  sheetOptionDescription: { color: wardrobePalette.muted, fontSize: 10, marginTop: 3 },
  confirmBackdrop: { alignItems: 'center', backgroundColor: wardrobePalette.backdrop, flex: 1, justifyContent: 'center', padding: 24 },
  confirmCard: { alignItems: 'center', backgroundColor: wardrobePalette.canvas, borderRadius: 22, padding: 22, width: '100%' },
  dangerIcon: { alignItems: 'center', backgroundColor: wardrobePalette.dangerSurface, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
  confirmTitle: { color: wardrobePalette.ink, fontSize: 20, fontWeight: '700', marginTop: 14 },
  confirmBody: { color: wardrobePalette.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: 'center' },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 20, width: '100%' },
  cancelButton: { alignItems: 'center', borderColor: wardrobePalette.border, borderRadius: 14, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 48 },
  cancelButtonText: { color: wardrobePalette.muted, fontSize: 13, fontWeight: '700' },
  confirmDeleteButton: { alignItems: 'center', backgroundColor: wardrobePalette.danger, borderRadius: 14, flex: 1.35, justifyContent: 'center', minHeight: 48 },
  confirmDeleteText: { color: wardrobePalette.white, fontSize: 13, fontWeight: '800' },
});
