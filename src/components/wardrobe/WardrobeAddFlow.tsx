import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Image as ImageIcon, Images, RotateCcw, X } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { wardrobePalette } from '../../constants/wardrobePalette';
import EdgeSwipeBack from '../navigation/EdgeSwipeBack';
import { haptics } from '../../lib/haptics';
import type { WardrobeImportSource } from '../../features/wardrobe/wardrobeImportQueue';

type AddFlowView = 'source' | 'cameraPreview' | 'bulkReview';

export interface WardrobeAddFlowProps {
  visible: boolean;
  onClose: () => void;
  onEnqueue: (assets: ImagePicker.ImagePickerAsset[], source: WardrobeImportSource) => void;
}

const PICKER_BASE_OPTIONS = {
  mediaTypes: 'images' as const,
  allowsEditing: false,
  quality: 0.85,
};

const showPermissionMessage = (
  title: string,
  message: string,
  canAskAgain: boolean,
) => {
  if (canAskAgain) {
    Alert.alert(title, message);
    return;
  }
  Alert.alert(title, `${message} Open Settings to allow access.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open Settings', onPress: () => void Linking.openSettings() },
  ]);
};

export function WardrobeAddFlow({ visible, onClose, onEnqueue }: WardrobeAddFlowProps) {
  const [view, setView] = useState<AddFlowView>('source');
  const [selectedAssets, setSelectedAssets] = useState<ImagePicker.ImagePickerAsset[]>([]);

  useEffect(() => {
    if (!visible) {
      setView('source');
      setSelectedAssets([]);
    }
  }, [visible]);

  const closeFlow = () => {
    setView('source');
    setSelectedAssets([]);
    onClose();
  };

  const openCamera = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (permission.status !== 'granted') {
        showPermissionMessage(
          'Camera access needed',
          'Allow camera access to photograph an item for your wardrobe.',
          permission.canAskAgain,
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        ...PICKER_BASE_OPTIONS,
        cameraType: ImagePicker.CameraType.back,
      });
      if (!result.canceled && result.assets[0]) {
        setSelectedAssets([result.assets[0]]);
        setView('cameraPreview');
      }
    } catch {
      Alert.alert('Camera unavailable', 'The camera could not be opened. Please try again.');
    }
  };

  const openLibrary = async (multiple: boolean) => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync(multiple ? {
        ...PICKER_BASE_OPTIONS,
        allowsMultipleSelection: true,
        selectionLimit: 10,
        orderedSelection: true,
      } : PICKER_BASE_OPTIONS);
      if (result.canceled || !result.assets?.length) return;

      if (multiple) {
        const assets = result.assets.slice(0, 10);
        if (result.assets.length > 10) {
          Alert.alert('10 photo limit', 'Only the first 10 selected photos can be added at once.');
        }
        setSelectedAssets(assets);
        setView('bulkReview');
        return;
      }

      haptics.tap();
      onEnqueue([result.assets[0]], 'library');
      closeFlow();
    } catch {
      Alert.alert('Photos unavailable', 'The photo library could not be opened. Please try again.');
    }
  };

  const confirmCameraPhoto = () => {
    if (!selectedAssets[0]) return;
    haptics.tap();
    onEnqueue([selectedAssets[0]], 'camera');
    closeFlow();
  };

  const confirmBulkPhotos = () => {
    if (selectedAssets.length === 0) return;
    haptics.tap();
    onEnqueue(selectedAssets, 'bulk');
    closeFlow();
  };

  const renderSourceSheet = () => (
    <View style={styles.overlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={closeFlow} accessibilityLabel="Close add menu" />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.sheetHeader}>
          <View>
            <Text style={styles.eyebrow}>ADD TO YOUR COLLECTION</Text>
            <Text style={styles.title}>Add wardrobe items</Text>
          </View>
          <TouchableOpacity onPress={closeFlow} style={styles.closeButton} accessibilityLabel="Close add flow">
            <X size={22} color={wardrobePalette.ink} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.sourceOption} onPress={() => void openCamera()} accessibilityLabel="Take Photo">
          <View style={styles.sourceIcon}><Camera size={22} color={wardrobePalette.ink} /></View>
          <View style={styles.sourceCopy}>
            <Text style={styles.sourceTitle}>Take Photo</Text>
            <Text style={styles.sourceDescription}>Photograph one item with your camera</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.sourceOption} onPress={() => void openLibrary(false)} accessibilityLabel="Choose Photo">
          <View style={styles.sourceIcon}><ImageIcon size={22} color={wardrobePalette.ink} /></View>
          <View style={styles.sourceCopy}>
            <Text style={styles.sourceTitle}>Choose Photo</Text>
            <Text style={styles.sourceDescription}>Add one photo from your library</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.sourceOption} onPress={() => void openLibrary(true)} accessibilityLabel="Add Multiple">
          <View style={styles.sourceIcon}><Images size={22} color={wardrobePalette.ink} /></View>
          <View style={styles.sourceCopy}>
            <Text style={styles.sourceTitle}>Add Multiple</Text>
            <Text style={styles.sourceDescription}>Select and review up to 10 photos</Text>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderCameraPreview = () => (
    <SafeAreaView style={styles.fullScreen}>
      <View style={styles.previewHeader}>
        <Text style={styles.previewTitle}>Review photo</Text>
        <TouchableOpacity onPress={closeFlow} style={styles.closeButton} accessibilityLabel="Close camera preview">
          <X size={22} color={wardrobePalette.ink} />
        </TouchableOpacity>
      </View>
      {selectedAssets[0] ? (
        <Image source={{ uri: selectedAssets[0].uri }} style={styles.cameraImage} resizeMode="contain" />
      ) : null}
      <View style={styles.previewActions}>
        <TouchableOpacity style={styles.secondaryButton} onPress={() => void openCamera()} accessibilityLabel="Retake photo">
          <RotateCcw size={18} color={wardrobePalette.ink} />
          <Text style={styles.secondaryButtonText}>Retake</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.primaryButton} onPress={confirmCameraPhoto} accessibilityLabel="Add camera photo to wardrobe">
          <Text style={styles.primaryButtonText}>Add Item</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  const renderBulkReview = () => (
    <SafeAreaView style={styles.fullScreen}>
      <View style={styles.previewHeader}>
        <View>
          <Text style={styles.eyebrow}>REVIEW SELECTION</Text>
          <Text style={styles.previewTitle}>{selectedAssets.length} photos selected</Text>
        </View>
        <TouchableOpacity onPress={closeFlow} style={styles.closeButton} accessibilityLabel="Cancel bulk review">
          <X size={22} color={wardrobePalette.ink} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.reviewGrid}>
        {selectedAssets.map((asset, index) => (
          <View key={`${asset.uri}-${index}`} style={styles.reviewTile}>
            <Image source={{ uri: asset.uri }} style={styles.reviewImage} resizeMode="cover" />
            <TouchableOpacity
              style={styles.removeButton}
              onPress={() => setSelectedAssets(current => current.filter((_, itemIndex) => itemIndex !== index))}
              accessibilityLabel={`Remove photo ${index + 1}`}
            >
              <X size={15} color={wardrobePalette.white} />
            </TouchableOpacity>
            <View style={styles.orderBadge}><Text style={styles.orderText}>{index + 1}</Text></View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.previewActions}>
        <TouchableOpacity style={styles.secondaryButton} onPress={closeFlow} accessibilityLabel="Cancel selected photos">
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.primaryButton, selectedAssets.length === 0 && styles.buttonDisabled]}
          onPress={confirmBulkPhotos}
          disabled={selectedAssets.length === 0}
          accessibilityLabel={`Add ${selectedAssets.length} items to wardrobe`}
        >
          <Text style={styles.primaryButtonText}>Add {selectedAssets.length} Items</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  return (
    <Modal
      visible={visible}
      transparent={view === 'source'}
      animationType={view === 'source' ? 'slide' : 'fade'}
      onRequestClose={closeFlow}
    >
      {/* The source picker is a small bottom sheet; only the full-screen review steps swipe back. */}
      <EdgeSwipeBack onBack={closeFlow} enabled={view !== 'source'}>
        {view === 'source'
          ? renderSourceSheet()
          : view === 'cameraPreview'
            ? renderCameraPreview()
            : renderBulkReview()}
      </EdgeSwipeBack>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: wardrobePalette.backdrop, flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: wardrobePalette.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 12,
    paddingBottom: 34,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    backgroundColor: wardrobePalette.silver,
    borderRadius: 3,
    height: 5,
    marginBottom: 8,
    width: 42,
  },
  sheetHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  eyebrow: { color: wardrobePalette.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: wardrobePalette.ink, fontSize: 25, fontWeight: '800', marginTop: 3 },
  closeButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.surfaceMuted,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  sourceOption: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.surface,
    borderColor: wardrobePalette.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    padding: 16,
  },
  sourceIcon: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.white,
    borderColor: wardrobePalette.border,
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  sourceCopy: { flex: 1, marginLeft: 13 },
  sourceTitle: { color: wardrobePalette.ink, fontSize: 16, fontWeight: '800' },
  sourceDescription: { color: wardrobePalette.muted, fontSize: 13, marginTop: 2 },
  fullScreen: { backgroundColor: wardrobePalette.white, flex: 1 },
  previewHeader: {
    alignItems: 'center',
    borderBottomColor: wardrobePalette.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  previewTitle: { color: wardrobePalette.ink, fontSize: 22, fontWeight: '800' },
  cameraImage: { backgroundColor: wardrobePalette.surface, flex: 1, margin: 20 },
  previewActions: {
    borderTopColor: wardrobePalette.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 20,
  },
  secondaryButton: {
    alignItems: 'center',
    borderColor: wardrobePalette.borderStrong,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 52,
  },
  secondaryButtonText: { color: wardrobePalette.ink, fontSize: 15, fontWeight: '800' },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.ink,
    borderRadius: 14,
    flex: 1.5,
    justifyContent: 'center',
    minHeight: 52,
  },
  primaryButtonText: { color: wardrobePalette.white, fontSize: 15, fontWeight: '800' },
  buttonDisabled: { backgroundColor: wardrobePalette.silver },
  reviewGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 20 },
  reviewTile: {
    aspectRatio: 0.8,
    backgroundColor: wardrobePalette.surface,
    borderColor: wardrobePalette.border,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    width: '31%',
  },
  reviewImage: { height: '100%', width: '100%' },
  removeButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.inkOverlay,
    borderRadius: 15,
    height: 30,
    justifyContent: 'center',
    position: 'absolute',
    right: 6,
    top: 6,
    width: 30,
  },
  orderBadge: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.whiteOverlayStrong,
    borderRadius: 12,
    bottom: 6,
    height: 24,
    justifyContent: 'center',
    left: 6,
    position: 'absolute',
    width: 24,
  },
  orderText: { color: wardrobePalette.ink, fontSize: 11, fontWeight: '800' },
});
