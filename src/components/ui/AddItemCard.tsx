import React, { useCallback, useRef, forwardRef, useImperativeHandle } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { Image as ImageIcon } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';

import { colors } from '../../constants/colors';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { visionAnalysisService } from '../../services/visionAnalysisService';

const pipelineLogsEnabled = process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS === 'true'
  || process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS === 'true';

const pipelineLog = (...args: unknown[]) => {
  if (pipelineLogsEnabled) {
    console.log('[WardrobePipeline]', ...args);
  }
};

export interface PendingWardrobeItem {
  tempId: string;
  localPreviewUri: string;
  status: 'processing' | 'completed' | 'failed';
  errorMessage?: string;
  asset?: ImagePicker.ImagePickerAsset;
}

export interface AddItemCardHandle {
  retryPipeline: (asset: ImagePicker.ImagePickerAsset, tempId: string) => void;
}

interface AddItemCardProps {
  onItemAdded: () => void;
  onProcessingStarted?: (pendingItem: PendingWardrobeItem) => void;
  onItemCompleted?: (tempId: string) => void;
  onProcessingFailed?: (tempId: string, error: string) => void;
  style?: object;
}

export const AddItemCard = forwardRef<AddItemCardHandle, AddItemCardProps>(function AddItemCard(
  {
    onItemAdded,
    onProcessingStarted,
    onItemCompleted,
    onProcessingFailed,
    style,
  },
  ref
) {
  const processingRef = useRef(false);

  const runPipeline = useCallback(async (asset: ImagePicker.ImagePickerAsset, tempId: string) => {
    try {
      pipelineLog('Starting background pipeline', {
        tempId,
        fileName: asset.fileName,
        width: asset.width,
        height: asset.height,
      });

      const analysisPromise = visionAnalysisService.analyzeFashionItem(asset.uri);

      pipelineLog('Uploading image to Supabase storage');
      const uploadedUrl = await searchItemToWardrobeService.uploadLocalImageToStorage(
        asset.uri,
        asset.fileName || `wardrobe-item-${Date.now()}.jpg`
      );

      if (!uploadedUrl) {
        throw new Error('Failed to upload image to wardrobe storage');
      }

      pipelineLog('Upload completed', { uploadedUrl });

      pipelineLog('Triggering flat lay conversion');
      const flatLayPromise = searchItemToWardrobeService.generateFlatLayPreview(uploadedUrl)
        .then(result => {
          pipelineLog('Flat lay preview result', result);
          return result;
        })
        .catch(error => {
          const message = error instanceof Error ? error.message : 'Flat lay conversion failed';
          pipelineLog('Flat lay preview error', message);
          return {
            status: 'failed' as const,
            flatLayUrl: null,
            error: message,
            metadata: {
              error_message: message,
              failed_at: new Date().toISOString(),
            },
          };
        });

      const analysisResponse = await analysisPromise;
      if (!analysisResponse.success || !analysisResponse.result) {
        throw new Error(analysisResponse.error?.message || 'Gemini could not analyze this photo');
      }

      pipelineLog('Gemini analysis result', analysisResponse.result);

      const flatLayResult = await flatLayPromise;

      pipelineLog('Saving uploaded item to wardrobe');
      const saveResult = await searchItemToWardrobeService.saveUserUploadedItem({
        imageUri: asset.uri,
        fileName: asset.fileName || `wardrobe-item-${Date.now()}.jpg`,
        width: asset.width,
        height: asset.height,
        uploadedImageUrl: uploadedUrl,
        analysis: analysisResponse.result,
        flatLayUrl: flatLayResult.flatLayUrl,
        flatLayStatus: flatLayResult.status,
        flatLayMetadata: flatLayResult.metadata || (
          flatLayResult.error
            ? {
                error_message: flatLayResult.error,
                failed_at: new Date().toISOString(),
              }
            : null
        ),
      }, { skipFlatLayTrigger: true });

      if (!saveResult.success || !saveResult.itemId) {
        throw new Error(saveResult.message || 'Failed to save item');
      }

      pipelineLog('Wardrobe pipeline completed successfully', { itemId: saveResult.itemId });
      onItemCompleted?.(tempId);
      onItemAdded();
    } catch (error) {
      pipelineLog('Wardrobe pipeline error', error);
      const message = error instanceof Error ? error.message : 'Unable to process this item.';
      onProcessingFailed?.(tempId, message);
    } finally {
      processingRef.current = false;
    }
  }, [onItemAdded, onItemCompleted, onProcessingFailed]);

  useImperativeHandle(ref, () => ({
    retryPipeline(asset: ImagePicker.ImagePickerAsset, tempId: string) {
      runPipeline(asset, tempId);
    },
  }), [runPipeline]);

  const handleAddItemPress = async () => {
    if (processingRef.current) return;

    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Photo library access is required to add wardrobe items.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsEditing: false,
        quality: 0.85,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        processingRef.current = true;

        onProcessingStarted?.({
          tempId,
          localPreviewUri: asset.uri,
          status: 'processing',
          asset,
        });

        runPipeline(asset, tempId);
      }
    } catch (error) {
      console.error('Error selecting wardrobe item:', error);
      Alert.alert('Error', 'Failed to access photo library. Please try again.');
      processingRef.current = false;
    }
  };

  return (
    <TouchableOpacity
      style={[styles.addItemCard, style]}
      onPress={handleAddItemPress}
      activeOpacity={0.8}
    >
      <View style={styles.addItemContent}>
        <View style={styles.iconContainer}>
          <ImageIcon size={32} color={colors.primary} strokeWidth={2} />
        </View>
        <Text style={styles.addItemTitle}>Add from wardrobe</Text>
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  addItemCard: {
    width: '100%',
    aspectRatio: 0.7,
    marginBottom: 16,
    backgroundColor: colors.background.card,
    borderRadius: 10,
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
    gap: 8,
  },
  iconContainer: {
    padding: 8,
    borderRadius: 999,
    backgroundColor: `${colors.primary}15`,
  },
  addItemTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
  },
});
