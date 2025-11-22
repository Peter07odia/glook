import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Modal,
  Image,
} from 'react-native';
import { Image as ImageIcon, CheckCircle2, AlertTriangle, X } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';

import { colors } from '../../constants/colors';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { visionAnalysisService } from '../../services/visionAnalysisService';
import { VisionAnalysisResult } from '../../types/vision';

const pipelineLogsEnabled = process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS === 'true'
  || process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS === 'true';

const pipelineLog = (...args: any[]) => {
  if (pipelineLogsEnabled) {
    console.log('[WardrobePipeline]', ...args);
  }
};

interface AddItemCardProps {
  onItemAdded: () => void;
  style?: any;
}

type FlowStep = 'idle' | 'analyzing' | 'uploading' | 'saving' | 'flatlay' | 'complete' | 'error';

const stepConfig: Array<{ key: Exclude<FlowStep, 'idle' | 'error'>; label: string }> = [
  { key: 'analyzing', label: 'Analyze item' },
  { key: 'uploading', label: 'Store photo' },
  { key: 'saving', label: 'Save to wardrobe' },
  { key: 'flatlay', label: 'Create flat lay' },
  { key: 'complete', label: 'Ready' },
];

export function AddItemCard({ onItemAdded, style }: AddItemCardProps) {
  const [flowVisible, setFlowVisible] = useState(false);
  const [flowStep, setFlowStep] = useState<FlowStep>('idle');
  const [flowError, setFlowError] = useState<string | null>(null);
  const [processingMessage, setProcessingMessage] = useState<string>('');
  const [analysis, setAnalysis] = useState<VisionAnalysisResult | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [localPreviewUri, setLocalPreviewUri] = useState<string | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [savedItemId, setSavedItemId] = useState<string | null>(null);
  const [flatLayStatus, setFlatLayStatus] = useState<'idle' | 'processing' | 'completed' | 'failed' | 'skipped'>('idle');
  const [flatLayImageUrl, setFlatLayImageUrl] = useState<string | null>(null);
  const previewImageUri = flatLayImageUrl || localPreviewUri;

  const resetFlow = useCallback(() => {
    setFlowStep('idle');
    setFlowError(null);
    setProcessingMessage('');
    setAnalysis(null);
    setUploadedImageUrl(null);
    setFlatLayImageUrl(null);
    setFlatLayStatus('idle');
    setSavedItemId(null);
    setSelectedAsset(null);
  }, []);

  const closeFlow = useCallback(() => {
    resetFlow();
    setFlowVisible(false);
  }, [resetFlow]);

  const startFlowForAsset = useCallback(async (asset: ImagePicker.ImagePickerAsset) => {
    pipelineLog('Starting wardrobe add flow', {
      fileName: asset.fileName,
      width: asset.width,
      height: asset.height,
    });
    setSelectedAsset(asset);
    setLocalPreviewUri(asset.uri);
    setFlowVisible(true);
    setFlowError(null);

    const finalizeSuccess = () => {
      setFlowStep('complete');
      onItemAdded();
    };

    try {
      pipelineLog('Analyzing image with Gemini', { uri: asset.uri });
      setFlowStep('analyzing');
      setProcessingMessage('Analyzing your item with Gemini...');
      const analysisResponse = await visionAnalysisService.analyzeFashionItem(asset.uri);

      if (!analysisResponse.success || !analysisResponse.result) {
        throw new Error(analysisResponse.error?.message || 'Gemini could not analyze this photo');
      }

      pipelineLog('Gemini analysis result', analysisResponse.result);
      setAnalysis(analysisResponse.result);

      pipelineLog('Uploading image to Supabase storage');
      setFlowStep('uploading');
      setProcessingMessage('Uploading securely to your wardrobe...');
      const uploadedUrl = await searchItemToWardrobeService.uploadLocalImageToStorage(
        asset.uri,
        asset.fileName || `wardrobe-item-${Date.now()}.jpg`
      );

      if (!uploadedUrl) {
        throw new Error('Failed to upload image to wardrobe storage');
      }

      setUploadedImageUrl(uploadedUrl);
      pipelineLog('Upload completed', { uploadedUrl });

      pipelineLog('Saving uploaded item to wardrobe');
      setFlowStep('saving');
      setProcessingMessage('Saving to your digital wardrobe...');
      const saveResult = await searchItemToWardrobeService.saveUserUploadedItem({
        imageUri: asset.uri,
        fileName: asset.fileName || `wardrobe-item-${Date.now()}.jpg`,
        width: asset.width,
        height: asset.height,
        uploadedImageUrl: uploadedUrl,
        analysis: analysisResponse.result,
      }, { skipFlatLayTrigger: true });

      if (!saveResult.success || !saveResult.itemId) {
        throw new Error(saveResult.message || 'Failed to save item');
      }

      setSavedItemId(saveResult.itemId);
      pipelineLog('Wardrobe save complete', { itemId: saveResult.itemId });

      setFlowStep('flatlay');
      setProcessingMessage('Creating a flat lay version...');
      pipelineLog('Triggering flat lay conversion', {
        fashionItemId: saveResult.itemId,
        uploadedUrl,
      });
      const flatLayResult = await searchItemToWardrobeService.requestFlatLayConversionIfNeeded(
        saveResult.itemId,
        uploadedUrl,
        { force: true }
      );

      setFlatLayStatus(flatLayResult.status);
      if (flatLayResult.flatLayUrl) {
        setFlatLayImageUrl(flatLayResult.flatLayUrl);
      }
      pipelineLog('Flat lay conversion response', flatLayResult);

      if (flatLayResult.status === 'completed') {
        setProcessingMessage('Flat lay ready!');
      } else if (flatLayResult.status === 'processing') {
        setProcessingMessage('Flat lay will finish shortly in the background.');
      } else if (flatLayResult.status === 'failed') {
        setProcessingMessage('Flat lay conversion failed—keeping original photo.');
      } else {
        setProcessingMessage('Using original photo for now.');
      }

      pipelineLog('Wardrobe pipeline completed successfully', { itemId: saveResult.itemId });
      finalizeSuccess();
    } catch (error) {
      pipelineLog('Wardrobe pipeline error', error);
      setFlowError(error instanceof Error ? error.message : 'Unable to process this item.');
      setFlowStep('error');
    }
  }, [onItemAdded]);

  const handleAddItemPress = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Photo library access is required to add wardrobe items.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.85,
      });

      if (!result.canceled && result.assets[0]) {
        await startFlowForAsset(result.assets[0]);
      }
    } catch (error) {
      console.error('Error selecting wardrobe item:', error);
      Alert.alert('Error', 'Failed to access photo library. Please try again.');
    }
  };

  const handleRetryFlatLay = useCallback(async () => {
    if (!savedItemId || !uploadedImageUrl) return;
    try {
      pipelineLog('Retrying flat lay conversion', { fashionItemId: savedItemId });
      setFlowError(null);
      setFlowStep('flatlay');
      setProcessingMessage('Re-trying flat lay conversion...');
      const flatLayResult = await searchItemToWardrobeService.requestFlatLayConversionIfNeeded(
        savedItemId,
        uploadedImageUrl,
        { force: true }
      );
      setFlatLayStatus(flatLayResult.status);
      if (flatLayResult.flatLayUrl) {
        setFlatLayImageUrl(flatLayResult.flatLayUrl);
      }
      pipelineLog('Flat lay retry result', flatLayResult);
      setFlowStep('complete');
    } catch (error) {
      pipelineLog('Flat lay retry error', error);
      setFlowError(error instanceof Error ? error.message : 'Flat lay conversion failed');
      setFlowStep('error');
    }
  }, [savedItemId, uploadedImageUrl]);

  const flowHeader = useMemo(() => (
    <View style={styles.flowHeader}>
      <Text style={styles.flowTitle}>Add to Wardrobe</Text>
      <TouchableOpacity onPress={closeFlow} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <X color={colors.text.primary} size={20} />
      </TouchableOpacity>
    </View>
  ), [closeFlow]);

  const renderStepIndicator = () => {
    const activeKey = flowStep === 'error' ? 'flatlay' : flowStep === 'idle' ? 'analyzing' : flowStep;
    const currentIndex = stepConfig.findIndex(step => step.key === activeKey);

    return (
      <View style={styles.stepList}>
        {stepConfig.map(({ key, label }, idx) => {
          const isActive = currentIndex === idx;
          const isCompleted = currentIndex > idx;
          return (
            <View key={key} style={styles.stepRow}>
              {isCompleted ? (
                <CheckCircle2 size={18} color={colors.primary} />
              ) : (
                <View style={[styles.stepBullet, isActive && styles.stepBulletActive]} />
              )}
              <Text style={[styles.stepLabel, isActive && styles.stepLabelActive]}>{label}</Text>
            </View>
          );
        })}
      </View>
    );
  };

  const renderStatus = () => {
    if (flowStep === 'complete') return null;
    if (flowStep === 'error') {
      return (
        <View style={styles.errorBanner}>
          <AlertTriangle color="#E5484D" size={18} />
          <Text style={styles.errorText}>{flowError || 'Something went wrong.'}</Text>
        </View>
      );
    }

    return (
      <View style={styles.statusRow}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.statusText}>{processingMessage}</Text>
      </View>
    );
  };

  const renderAnalysisSummary = () => {
    if (!analysis) return null;
    return (
      <View style={styles.analysisCard}>
        <Text style={styles.sectionTitle}>Gemini summary</Text>
        <Text style={styles.analysisDescription}>{analysis.description}</Text>
        <View style={styles.analysisTags}>
          <Text style={styles.analysisTag}>{analysis.category}</Text>
          {analysis.colors?.primary && <Text style={styles.analysisTag}>{analysis.colors.primary}</Text>}
          {analysis.brandHints?.[0] && <Text style={styles.analysisTag}>{analysis.brandHints[0]}</Text>}
        </View>
      </View>
    );
  };

  const renderFlatLayStatus = () => {
    if (flowStep === 'complete' || flowStep === 'error') {
      return (
        <View style={styles.analysisCard}>
          <Text style={styles.sectionTitle}>Flat lay status</Text>
          <Text style={styles.analysisDescription}>
            {flatLayStatus === 'completed' && flatLayImageUrl
              ? 'Flat lay ready! This version is perfect for try-ons.'
              : flatLayStatus === 'processing'
              ? 'Processing in the background. You can close this window—your wardrobe will update automatically.'
              : flatLayStatus === 'failed'
              ? 'We will keep the original image. You can retry conversion anytime.'
              : 'Original photo saved to wardrobe.'}
          </Text>
          {flatLayStatus === 'failed' && (
            <TouchableOpacity style={styles.secondaryButton} onPress={handleRetryFlatLay}>
              <Text style={styles.secondaryButtonText}>Retry flat lay conversion</Text>
            </TouchableOpacity>
          )}
        </View>
      );
    }
    return null;
  };

  const renderCompletion = () => (
    <View style={styles.completionCard}>
      <CheckCircle2 size={28} color={colors.primary} />
      <Text style={styles.completionTitle}>Item saved to wardrobe</Text>
      <Text style={styles.completionSubtitle}>
        {flatLayStatus === 'completed'
          ? 'Background removed version is ready.'
          : 'Flat lay is generating in the background—you’ll see it in your wardrobe soon.'}
      </Text>
      <TouchableOpacity style={styles.primaryButton} onPress={closeFlow}>
        <Text style={styles.primaryButtonText}>Done</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <>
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
          <Text style={styles.addItemSubtitle}>Gemini cleans your photo into a flat lay</Text>
        </View>
      </TouchableOpacity>

      <Modal visible={flowVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {flowHeader}

            {previewImageUri && (
              <View style={styles.previewImageWrapper}>
                <Image source={{ uri: previewImageUri }} style={styles.previewImage} />
                {flatLayImageUrl && (
                  <View style={styles.previewBadge}>
                    <Text style={styles.previewBadgeText}>Flat lay preview</Text>
                  </View>
                )}
              </View>
            )}

            {renderStepIndicator()}
            {renderStatus()}

            {renderAnalysisSummary()}
            {renderFlatLayStatus()}

            {flowStep === 'complete' && renderCompletion()}

            {flowStep === 'error' && (
              <View style={styles.errorActions}>
                <TouchableOpacity style={styles.primaryButton} onPress={() => selectedAsset && startFlowForAsset(selectedAsset)}>
                  <Text style={styles.primaryButtonText}>Try again</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondaryButton} onPress={closeFlow}>
                  <Text style={styles.secondaryButtonText}>Close</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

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
  addItemSubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: colors.background.main,
    borderRadius: 20,
    padding: 20,
    gap: 12,
    maxHeight: '90%',
  },
  flowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  flowTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
  },
  previewImageWrapper: {
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: 12,
    resizeMode: 'cover',
  },
  previewBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  previewBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  stepList: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBullet: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.background.off,
  },
  stepBulletActive: {
    backgroundColor: colors.primary,
  },
  stepLabel: {
    fontSize: 12,
    color: colors.text.secondary,
  },
  stepLabelActive: {
    color: colors.text.primary,
    fontWeight: '600',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 14,
    color: colors.text.primary,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
  },
  secondaryButton: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.text.secondary,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  secondaryButtonText: {
    color: colors.text.primary,
    fontWeight: '600',
  },
  analysisCard: {
    backgroundColor: colors.background.off,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  analysisDescription: {
    fontSize: 13,
    color: colors.text.primary,
  },
  analysisTags: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  analysisTag: {
    fontSize: 11,
    color: colors.text.secondary,
    backgroundColor: 'rgba(0,0,0,0.05)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(229,72,77,0.12)',
    padding: 10,
    borderRadius: 10,
  },
  errorText: {
    color: '#E5484D',
    flex: 1,
    fontSize: 13,
  },
  errorActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  completionCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16,
  },
  completionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  completionSubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
  },
});
