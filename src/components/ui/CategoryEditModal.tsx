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
import { itemCategorizationService, type CategoryType } from '../../services/itemCategorizationService';
import { logger } from '../../lib/logger';

interface CategoryEditModalProps {
  visible: boolean;
  onClose: () => void;
  itemId: string;
  currentCategory: CategoryType;
  userId: string;
  onSuccess?: (newCategory: CategoryType) => void;
  onDelete?: () => void;
}

interface CategoryOption {
  type: CategoryType;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  description: string;
}

const CATEGORY_OPTIONS: CategoryOption[] = [
  {
    type: 'outfit_set',
    label: 'Sets',
    icon: 'cube-outline',
    description: 'Coordinated tops and bottoms sold together',
  },
  {
    type: 'tops',
    label: 'Tops',
    icon: 'shirt-outline',
    description: 'Shirts, t-shirts, blouses, sweaters',
  },
  {
    type: 'bottoms',
    label: 'Bottoms',
    icon: 'square-outline',
    description: 'Pants, jeans, skirts, shorts',
  },
  {
    type: 'dresses',
    label: 'Dresses',
    icon: 'woman-outline',
    description: 'One-piece dresses and gowns',
  },
  {
    type: 'outerwear',
    label: 'Outerwear',
    icon: 'fitness-outline',
    description: 'Jackets, coats, blazers, cardigans',
  },
  {
    type: 'footwear',
    label: 'Footwear',
    icon: 'footsteps-outline',
    description: 'Shoes, boots, sneakers, sandals',
  },
  {
    type: 'accessories',
    label: 'Accessories',
    icon: 'glasses-outline',
    description: 'Bags, belts, jewelry, hats, scarves',
  },
];

export const CategoryEditModal: React.FC<CategoryEditModalProps> = ({
  visible,
  onClose,
  itemId,
  currentCategory,
  userId,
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

      const result = await itemCategorizationService.manuallyUpdateCategory(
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
              <Ionicons name="close" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          {/* Category Options */}
          <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
            {CATEGORY_OPTIONS.map((option) => {
              const isSelected = selectedCategory === option.type;
              const isCurrent = currentCategory === option.type;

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
                    <Ionicons
                      name={option.icon}
                      size={28}
                      color={isSelected ? '#FF6B9D' : '#666'}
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
                    <Ionicons name="checkmark-circle" size={24} color="#FF6B9D" />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Error Message */}
          {error && (
            <View style={styles.errorContainer}>
              <Ionicons name="alert-circle" size={20} color="#DC2626" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Delete Button Section */}
          {onDelete && (
            <View style={styles.deleteSection}>
              {showDeleteConfirm ? (
                <View style={styles.deleteConfirmContainer}>
                  <View style={styles.deleteConfirmContent}>
                    <Ionicons name="warning" size={24} color="#DC2626" />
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
                  <Ionicons name="trash-outline" size={20} color="#DC2626" />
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
                <ActivityIndicator color="#FFF" size="small" />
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
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFF',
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
    color: '#1F2937',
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
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  categoryOptionSelected: {
    backgroundColor: '#FFF1F7',
    borderColor: '#FF6B9D',
  },
  categoryIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFF',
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
    color: '#1F2937',
    marginRight: 8,
  },
  categoryLabelSelected: {
    color: '#FF6B9D',
  },
  currentBadge: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  currentBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E40AF',
  },
  categoryDescription: {
    fontSize: 13,
    color: '#6B7280',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    padding: 12,
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 8,
  },
  errorText: {
    fontSize: 14,
    color: '#DC2626',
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
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#6B7280',
  },
  saveButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#FF6B9D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonDisabled: {
    backgroundColor: '#E5E7EB',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
  deleteSection: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    marginTop: 12,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  deleteButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#DC2626',
    marginLeft: 8,
  },
  deleteConfirmContainer: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#FCA5A5',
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
    color: '#DC2626',
    marginBottom: 4,
  },
  deleteConfirmMessage: {
    fontSize: 14,
    color: '#991B1B',
  },
  deleteConfirmButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  deleteConfirmCancelButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  deleteConfirmCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
  },
  deleteConfirmButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#DC2626',
    alignItems: 'center',
  },
  deleteConfirmButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFF',
  },
});

export default CategoryEditModal;
