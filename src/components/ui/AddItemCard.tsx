import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Image as ImageIcon } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';

import { colors } from '../../constants/colors';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';

interface AddItemCardProps {
  onItemAdded: () => void;
  style?: any;
}

export function AddItemCard({ onItemAdded, style }: AddItemCardProps) {
  const [isUploading, setIsUploading] = useState(false);

  const handleAddItemPress = async () => {
    try {
      // Request permission to access photo library
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permission needed',
          'Photo library access is required to add items from your photos'
        );
        return;
      }

      // Launch image picker
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        setIsUploading(true);

        try {
          const selectedImage = result.assets[0];

          // Save the user-uploaded item to wardrobe
          const saveResult = await searchItemToWardrobeService.saveUserUploadedItem({
            imageUri: selectedImage.uri,
            fileName: selectedImage.fileName || `fashion-item-${Date.now()}.jpg`,
            width: selectedImage.width,
            height: selectedImage.height,
          });

          if (saveResult.success) {
            Alert.alert('Success', saveResult.message);
            onItemAdded(); // Refresh the wardrobe list
          } else {
            Alert.alert('Upload Failed', saveResult.message);
          }
        } catch (error) {
          console.error('Error saving uploaded item:', error);
          Alert.alert('Upload Failed', 'Failed to add item to wardrobe. Please try again.');
        } finally {
          setIsUploading(false);
        }
      }
    } catch (error) {
      console.error('Error in handleAddItemPress:', error);
      Alert.alert('Error', 'Failed to access photo library. Please try again.');
      setIsUploading(false);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.addItemCard, style]}
      onPress={handleAddItemPress}
      disabled={isUploading}
      activeOpacity={0.7}
    >
      <View style={styles.addItemContent}>
        {isUploading ? (
          <>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.uploadingText}>Uploading...</Text>
          </>
        ) : (
          <>
            <View style={styles.iconContainer}>
              <ImageIcon
                size={32}
                color={colors.primary}
                strokeWidth={2}
              />
            </View>
            <Text style={styles.addItemTitle}>Add from Photos</Text>
            <Text style={styles.addItemSubtitle}>Choose an item from your photo library</Text>
          </>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  addItemCard: {
    width: '48%',
    aspectRatio: 0.75, // Match wardrobe item aspect ratio
    marginBottom: 16,
    backgroundColor: colors.background.card,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },

  addItemContent: {
    justifyContent: 'center',
    alignItems: 'center',
    flex: 1,
  },

  iconContainer: {
    marginBottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  addItemTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 4,
  },

  addItemSubtitle: {
    fontSize: 12,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 16,
  },

  uploadingText: {
    fontSize: 14,
    color: colors.text.secondary,
    marginTop: 8,
    fontWeight: '500',
  },
});