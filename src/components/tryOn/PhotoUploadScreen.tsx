import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  Linking,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import {
  X,
  Plus,
  Camera,
  Upload,
  Check,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';

import { Button } from '../ui/Button';
import { Heading, AppText } from '../ui/Typography';
import { colors } from '../../constants/colors';
import ModalSwipeBackHandler from '../shared/ModalSwipeBackHandler';
import { PhotoCropScreen } from './PhotoCropScreen';

interface PhotoUploadScreenProps {
  visible: boolean;
  onClose: () => void;
  onPhotosUploaded: (photos: { front?: string; side?: string; back?: string; face?: string }) => void;
}

interface PhotoSlot {
  id: 'front' | 'side' | 'back' | 'face';
  title: string;
  image: string | null;
  example: number; // require()'d asset module id for the example photo
  required?: boolean;
}

// Example images shown as the faded empty-state of each upload tile
const frontViewImage = require('../../../assets/front-view.png');
const faceViewImage = require('../../../assets/face-view.jpg');
const sideViewImage = require('../../../assets/side-view.png');
const backViewImage = require('../../../assets/back-view.png');

const showPermissionSettingsAlert = (message: string) => {
  Alert.alert('Permission needed', `${message} Open Settings to allow access.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open Settings', onPress: () => void Linking.openSettings() },
  ]);
};

export function PhotoUploadScreen({ visible, onClose, onPhotosUploaded }: PhotoUploadScreenProps) {
  const [photos, setPhotos] = useState<PhotoSlot[]>([
    { id: 'front', title: 'Front View', image: null, example: frontViewImage, required: true },
    { id: 'face', title: 'Face Selfie', image: null, example: faceViewImage },
    { id: 'side', title: 'Side View', image: null, example: sideViewImage },
    { id: 'back', title: 'Back View', image: null, example: backViewImage },
  ]);

  const [showImagePicker, setShowImagePicker] = useState<string | null>(null);
  // Picked photo awaiting the 3:4 crop step before it fills its slot.
  const [cropDraft, setCropDraft] = useState<{ photoId: string; uri: string } | null>(null);

  const handleCropConfirmed = (croppedUri: string) => {
    if (cropDraft) {
      setPhotos(prev =>
        prev.map(photo =>
          photo.id === cropDraft.photoId ? { ...photo, image: croppedUri } : photo
        )
      );
    }
    setCropDraft(null);
  };

  const handlePhotoSelection = async (photoId: string, method: 'camera' | 'gallery') => {
    try {
      let result;

      if (method === 'camera') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          showPermissionSettingsAlert('Camera access is required to take photos.');
          return;
        }

        result = await ImagePicker.launchCameraAsync({
          mediaTypes: 'images',
          allowsEditing: false,
          quality: 0.8,
        });
      } else {
        // Modern iOS and Android photo pickers grant access only to the item
        // the user selects, so full-library permission is not required here.
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: 'images',
          allowsEditing: false,
          quality: 0.8,
        });
      }

      if (!result.canceled && result.assets[0]) {
        setCropDraft({ photoId, uri: result.assets[0].uri });
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to select image');
    } finally {
      setShowImagePicker(null);
    }
  };

  const removePhoto = (photoId: string) => {
    setPhotos(prev => 
      prev.map(photo => 
        photo.id === photoId 
          ? { ...photo, image: null }
          : photo
      )
    );
  };

  const hasMinimumPhotos = photos.find(photo => photo.id === 'front')?.image !== null;

  const handleProcessPhotos = () => {
    const photoData = photos.reduce((acc, photo) => {
      if (photo.image) {
        acc[photo.id] = photo.image;
      }
      return acc;
    }, {} as { front?: string; side?: string; back?: string; face?: string });

    onPhotosUploaded(photoData);
  };

  const renderPhotoSlot = (photo: PhotoSlot) => (
    <TouchableOpacity
      key={photo.id}
      accessibilityRole="button"
      accessibilityLabel={`Add ${photo.title} photo`}
      style={[styles.gridTile, photo.image && styles.gridTileFilled]}
      activeOpacity={0.85}
      onPress={() => setShowImagePicker(photo.id)}
    >
      {photo.image ? (
        <>
          <Image
            testID={`photo-slot-filled-${photo.id}`}
            source={{ uri: photo.image }}
            style={styles.tileImage}
          />
          <TouchableOpacity
            style={styles.removeButton}
            onPress={() => removePhoto(photo.id)}
          >
            <X size={16} color="#fff" />
          </TouchableOpacity>
          <View style={styles.successIndicator}>
            <Check size={16} color="#fff" />
          </View>
        </>
      ) : (
        <>
          <Image source={photo.example} style={styles.tileExampleImage} />
          <View style={styles.tileOverlay}>
            <View style={styles.plusIcon}>
              <Plus size={28} color={colors.primary} />
            </View>
            <Text style={styles.tileTitle}>{photo.title}</Text>
            <Text style={styles.tileSubtitle}>
              {photo.required ? 'Required' : 'Optional'}
            </Text>
          </View>
        </>
      )}
    </TouchableOpacity>
  );

  const renderImagePickerModal = () => (
    <Modal
      visible={showImagePicker !== null}
      transparent
      animationType="fade"
      onRequestClose={() => setShowImagePicker(null)}
    >
      <BlurView intensity={95} style={styles.pickerOverlay}>
        <View style={styles.pickerModal}>
          <Text style={styles.pickerTitle}>Add Photo</Text>
          
          <View style={styles.pickerOptions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Take Photo"
              style={styles.pickerOption}
              onPress={() => handlePhotoSelection(showImagePicker!, 'camera')}
            >
              <View style={styles.pickerOptionIcon}>
                <Camera size={24} color="#fff" />
              </View>
              <Text style={styles.pickerOptionTitle}>Take Photo</Text>
              <Text style={styles.pickerOptionSubtitle}>Use camera</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Choose from Gallery"
              style={[styles.pickerOption, styles.pickerOptionSecondary]}
              onPress={() => handlePhotoSelection(showImagePicker!, 'gallery')}
            >
              <View style={[styles.pickerOptionIcon, styles.pickerOptionIconSecondary]}>
                <Upload size={24} color={colors.primary} />
              </View>
              <Text style={[styles.pickerOptionTitle, styles.pickerOptionTitleSecondary]}>Choose from Gallery</Text>
              <Text style={[styles.pickerOptionSubtitle, styles.pickerOptionSubtitleSecondary]}>Select existing photo</Text>
            </TouchableOpacity>
          </View>
          
          <TouchableOpacity
            style={styles.pickerCloseButton}
            onPress={() => setShowImagePicker(null)}
          >
            <X size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </BlurView>
    </Modal>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <ModalSwipeBackHandler enabled={cropDraft === null} threshold={100} onClose={onClose}>
        <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <X size={24} color={colors.textSecondary} />
          </TouchableOpacity>
          <Heading style={styles.title}>Photo Upload</Heading>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.content}>
          {/* 2x2 example-as-slot grid */}
          <View style={styles.photoGrid}>
            {photos.map(renderPhotoSlot)}
          </View>

          <Text style={styles.privacyNote}>Photos are deleted after processing</Text>
        </View>

        {/* Process Button */}
        <View style={styles.footer}>
          <Button
            title="Create Avatar"
            onPress={handleProcessPhotos}
            disabled={!hasMinimumPhotos}
            variant={hasMinimumPhotos ? "primary" : "secondary"}
            style={styles.processButton}
          />
        </View>

        {renderImagePickerModal()}

        <PhotoCropScreen
          visible={cropDraft !== null}
          imageUri={cropDraft?.uri ?? null}
          onCancel={() => setCropDraft(null)}
          onConfirm={handleCropConfirmed}
        />
      </SafeAreaView>
      </ModalSwipeBackHandler>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.text.primary,
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  privacyNote: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 16,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14,
  },
  gridTile: {
    width: '48%',
    aspectRatio: 3 / 4,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.background.off,
    borderWidth: 1,
    borderColor: colors.border.light,
    position: 'relative',
  },
  gridTileFilled: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  tileImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  tileExampleImage: {
    width: '100%',
    height: '100%',
    opacity: 0.45,
    resizeMode: 'contain',
  },
  tileOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  plusIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.background.main,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tileTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
    marginTop: 6,
  },
  tileSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  removeButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  successIndicator: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footer: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border.light,
  },
  processButton: {
    marginBottom: 8,
  },
  // Image Picker Modal Styles
  pickerOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerModal: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 20,
    padding: 24,
    margin: 20,
    width: '90%',
    maxWidth: 400,
    position: 'relative',
  },
  pickerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 20,
  },
  pickerOptions: {
    flexDirection: 'row',
    gap: 12,
  },
  pickerOption: {
    flex: 1,
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    backgroundColor: colors.primary,
  },
  pickerOptionSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: colors.primary,
  },
  pickerOptionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  pickerOptionIconSecondary: {
    backgroundColor: colors.primary,
  },
  pickerOptionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },
  pickerOptionTitleSecondary: {
    color: colors.primary,
  },
  pickerOptionSubtitle: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  pickerOptionSubtitleSecondary: {
    color: colors.textSecondary,
  },
  pickerCloseButton: {
    position: 'absolute',
    top: -12,
    right: -12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 8,
  },
}); 
