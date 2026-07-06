// Category Edit Modal - Manual category override for wardrobe items
import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CoatHanger,
  Dress,
  Handbag,
  Pants,
  Sneaker,
  Stack,
  TShirt,
  type Icon,
} from 'phosphor-react-native';
import { itemCategorizationService, type CategoryType } from '../../services/itemCategorizationService';
import { logger } from '../../lib/logger';
import {
  WARDROBE_CATEGORY_OPTIONS,
  type WardrobeCategoryIcon,
} from '../../constants/wardrobeCategories';
import { wardrobePalette } from '../../constants/wardrobePalette';

interface CategoryEditModalProps {
  visible: boolean;
  onClose: () => void;
  itemId: string;
  currentCategory: CategoryType;
  userId: string;
  onPersistCategory?: (newCategory: CategoryType) => Promise<{ success: boolean; error?: string }>;
  onSuccess?: (newCategory: CategoryType) => void;
  onDelete?: () => void;
}

const CATEGORY_ICONS: Record<WardrobeCategoryIcon, Icon> = {
  stack: Stack,
  't-shirt': TShirt,
  pants: Pants,
  dress: Dress,
  'coat-hanger': CoatHanger,
  sneaker: Sneaker,
  handbag: Handbag,
};

export const CategoryEditModal: React.FC<CategoryEditModalProps> = ({
  visible,
  onClose,
  itemId,
  currentCategory,
  userId,
  onPersistCategory,
  onSuccess,
  onDelete,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>(currentCategory);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleSave = async () => {
    if (selectedCategory === currentCategory) {
      onClose();
      return;
    }

    setIsUpdating(true);
    setError(null);

    try {
      logger.info('Updating category manually', {
        itemId,
        from: currentCategory,
        to: selectedCategory,
      }, 'categorization');

      const result = onPersistCategory
        ? await onPersistCategory(selectedCategory)
        : await itemCategorizationService.manuallyUpdateCategory(
            itemId,
            selectedCategory,
            userId
          );

      if (result.success) {
        logger.info('Category updated successfully', { itemId, selectedCategory }, 'categorization');
        onSuccess?.(selectedCategory);
        onClose();
      } else {
        setError(result.error || 'Failed to update category');
      }
    } catch (err: any) {
      logger.error('Category update error', err, 'categorization');
      setError(err?.message || 'An error occurred');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = () => {
    if (!showDeleteConfirm) {
      setShowDeleteConfirm(true);
      return;
    }

    logger.info('Deleting item from wardrobe', { itemId }, 'categorization');
    onDelete?.();
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>Change Category</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={24} color={wardrobePalette.muted} />
            </TouchableOpacity>
          </View>

          {/* Category Options */}
          <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
            {WARDROBE_CATEGORY_OPTIONS.map((option) => {
              const isSelected = selectedCategory === option.type;
              const isCurrent = currentCategory === option.type;
              const CategoryIcon = CATEGORY_ICONS[option.icon];

              return (
                <TouchableOpacity
                  key={option.type}
                  style={[
                    styles.categoryOption,
                    isSelected && styles.categoryOptionSelected,
                  ]}
                  onPress={() => setSelectedCategory(option.type)}
                  activeOpacity={0.7}
                >
                  <View style={styles.categoryIcon}>
                    <CategoryIcon
                      size={28}
                      color={isSelected ? wardrobePalette.ink : wardrobePalette.muted}
                      weight="regular"
                    />
                  </View>
                  <View style={styles.categoryInfo}>
                    <View style={styles.categoryLabelRow}>
                      <Text
                        style={[
                          styles.categoryLabel,
                          isSelected && styles.categoryLabelSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                      {isCurrent && (
                        <View style={styles.currentBadge}>
                          <Text style={styles.currentBadgeText}>Current</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.categoryDescription}>{option.description}</Text>
                  </View>
                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={24} color={wardrobePalette.ink} />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Error Message */}
          {error && (
            <View style={styles.errorContainer}>
              <Ionicons name="alert-circle" size={20} color={wardrobePalette.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Delete Button Section */}
          {onDelete && (
            <View style={styles.deleteSection}>
              {showDeleteConfirm ? (
                <View style={styles.deleteConfirmContainer}>
                  <View style={styles.deleteConfirmContent}>
                    <Ionicons name="warning" size={24} color={wardrobePalette.danger} />
                    <View style={styles.deleteConfirmText}>
                      <Text style={styles.deleteConfirmTitle}>Delete this item?</Text>
                      <Text style={styles.deleteConfirmMessage}>
                        This will remove it from your wardrobe
                      </Text>
                    </View>
                  </View>
                  <View style={styles.deleteConfirmButtons}>
                    <TouchableOpacity
                      style={styles.deleteConfirmCancelButton}
                      onPress={() => setShowDeleteConfirm(false)}
                    >
                      <Text style={styles.deleteConfirmCancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.deleteConfirmButton}
                      onPress={handleDelete}
                    >
                      <Text style={styles.deleteConfirmButtonText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.deleteButton}
                  onPress={handleDelete}
                  disabled={isUpdating}
                >
                  <Ionicons name="trash-outline" size={20} color={wardrobePalette.danger} />
                  <Text style={styles.deleteButtonText}>Delete from Wardrobe</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Action Buttons */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onClose}
              disabled={isUpdating}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.saveButton,
                (isUpdating || selectedCategory === currentCategory) &&
                  styles.saveButtonDisabled,
              ]}
              onPress={handleSave}
              disabled={isUpdating || selectedCategory === currentCategory}
            >
              {isUpdating ? (
                <ActivityIndicator color={wardrobePalette.white} size="small" />
              ) : (
                <Text style={styles.saveButtonText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: wardrobePalette.backdrop,
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: wardrobePalette.canvas,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 20,
    paddingBottom: 40,
    maxHeight: '80%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: wardrobePalette.ink,
  },
  closeButton: {
    padding: 4,
  },
  content: {
    paddingHorizontal: 20,
  },
  categoryOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: wardrobePalette.surface,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  categoryOptionSelected: {
    backgroundColor: wardrobePalette.surfaceMuted,
    borderColor: wardrobePalette.ink,
  },
  categoryIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: wardrobePalette.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  categoryInfo: {
    flex: 1,
  },
  categoryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  categoryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: wardrobePalette.ink,
    marginRight: 8,
  },
  categoryLabelSelected: {
    color: wardrobePalette.ink,
  },
  currentBadge: {
    backgroundColor: wardrobePalette.silver,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  currentBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: wardrobePalette.ink,
  },
  categoryDescription: {
    fontSize: 13,
    color: wardrobePalette.muted,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: wardrobePalette.dangerSurface,
    padding: 12,
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 8,
  },
  errorText: {
    fontSize: 14,
    color: wardrobePalette.danger,
    marginLeft: 8,
    flex: 1,
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: wardrobePalette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: wardrobePalette.muted,
  },
  saveButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: wardrobePalette.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonDisabled: {
    backgroundColor: wardrobePalette.surfaceMuted,
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: wardrobePalette.white,
  },
  deleteSection: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: wardrobePalette.border,
    marginTop: 12,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: wardrobePalette.dangerBorder,
    backgroundColor: wardrobePalette.dangerSurface,
  },
  deleteButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: wardrobePalette.danger,
    marginLeft: 8,
  },
  deleteConfirmContainer: {
    backgroundColor: wardrobePalette.dangerSurface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: wardrobePalette.dangerBorder,
  },
  deleteConfirmContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  deleteConfirmText: {
    flex: 1,
    marginLeft: 12,
  },
  deleteConfirmTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: wardrobePalette.danger,
    marginBottom: 4,
  },
  deleteConfirmMessage: {
    fontSize: 14,
    color: wardrobePalette.dangerDark,
  },
  deleteConfirmButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  deleteConfirmCancelButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: wardrobePalette.canvas,
    borderWidth: 1,
    borderColor: wardrobePalette.border,
    alignItems: 'center',
  },
  deleteConfirmCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: wardrobePalette.muted,
  },
  deleteConfirmButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: wardrobePalette.danger,
    alignItems: 'center',
  },
  deleteConfirmButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: wardrobePalette.white,
  },
});

export default CategoryEditModal;
