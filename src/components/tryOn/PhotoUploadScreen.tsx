import React, { useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Camera, Check, Plus, Upload, X } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';

import { Button } from '../ui/Button';
import { Heading } from '../ui/Typography';
import { colors } from '../../constants/colors';
import EdgeSwipeBack from '../navigation/EdgeSwipeBack';
import { PhotoCropScreen } from './PhotoCropScreen';
import { checkPhotoSize, getPhotoGuide, photoGuideTips } from './photoGuide';

interface PhotoUploadScreenProps {
  visible: boolean;
  onClose: () => void;
  onPhotosUploaded: (photos: { front?: string; side?: string; back?: string; face?: string }) => void;
  gender?: string | null;
}

const showPermissionSettingsAlert = (message: string) => {
  Alert.alert('Permission needed', `${message} Open Settings to allow access.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open Settings', onPress: () => void Linking.openSettings() },
  ]);
};

export function PhotoUploadScreen({ visible, onClose, onPhotosUploaded, gender }: PhotoUploadScreenProps) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [cropDraft, setCropDraft] = useState<string | null>(null);
  const { goodExamples, avoidExamples } = getPhotoGuide(gender);

  const handlePhotoSelection = async (method: 'camera' | 'gallery') => {
    setShowImagePicker(false);
    try {
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: 'images',
        allowsEditing: false,
        quality: 1,
      };
      let result;
      if (method === 'camera') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          showPermissionSettingsAlert('Camera access is required to take photos.');
          return;
        }
        result = await ImagePicker.launchCameraAsync(options);
      } else {
        // The system picker only grants access to the selected item.
        result = await ImagePicker.launchImageLibraryAsync(options);
      }
      if (result.canceled || !result.assets[0]) return;

      const { uri, width, height } = result.assets[0];
      const size = checkPhotoSize(width, height);
      if (size === 'too-small') {
        Alert.alert('Photo too small', 'This photo is too small for a sharp avatar. Pick a higher-quality photo.');
        return;
      }
      if (size === 'landscape') {
        Alert.alert('A tall, head-to-feet photo works best', undefined, [
          { text: 'Choose another', style: 'cancel', onPress: () => setShowImagePicker(true) },
          { text: 'Use anyway', onPress: () => setCropDraft(uri) },
        ]);
        return;
      }
      setCropDraft(uri);
    } catch {
      Alert.alert('Error', 'Failed to select image');
    }
  };

  const handleCropConfirmed = (croppedUri: string) => {
    if (cropDraft) setPhoto(croppedUri);
    setCropDraft(null);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet"
      onRequestClose={showImagePicker ? () => setShowImagePicker(false) : onClose}>
      <EdgeSwipeBack enabled={cropDraft === null && !showImagePicker} onBack={onClose}>
        <SafeAreaView style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close photo upload" onPress={onClose}>
              <X size={24} color={colors.textSecondary} />
            </TouchableOpacity>
            <Heading style={styles.title}>Photo Upload</Heading>
            <View style={styles.headerSpacer} />
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.photoSlot}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={photo ? 'Replace full-body photo' : 'Add full-body photo'}
                style={styles.slotButton}
                activeOpacity={0.85}
                onPress={() => setShowImagePicker(true)}
              >
                {photo ? (
                  <Image testID="photo-slot-filled-front" source={{ uri: photo }} style={styles.uploadedPhoto} resizeMode="contain" />
                ) : (
                  <>
                    <View style={styles.slotExamples} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                      {goodExamples.map(example => (
                        <Image key={example.id} source={example.source} style={styles.slotExample} resizeMode="contain"
                          accessibilityLabel={example.accessibilityLabel} />
                      ))}
                    </View>
                    <View style={styles.slotOverlay}>
                      <View style={styles.plusIcon}><Plus size={26} color={colors.primary} /></View>
                      <Text style={styles.slotTitle}>Full-body photo</Text>
                    </View>
                  </>
                )}
              </TouchableOpacity>
              {photo && (
                <TouchableOpacity style={styles.removeButton} accessibilityRole="button" accessibilityLabel="Remove full-body photo"
                  onPress={() => setPhoto(null)}>
                  <X size={18} color="#fff" />
                </TouchableOpacity>
              )}
            </View>

            <Heading style={styles.guideTitle}>How to get the best avatar</Heading>
            <View style={styles.goodGuide}>
              <View style={styles.goodExamples}>
                {goodExamples.map(example => (
                  <View key={example.id} style={[styles.goodCard, goodExamples.length > 1 && styles.compactGoodCard]}>
                    <Image accessible accessibilityLabel={example.accessibilityLabel} source={example.source} style={styles.guideImage} />
                    <View style={[styles.badge, styles.goodBadge]}><Check size={13} color="#fff" /></View>
                  </View>
                ))}
              </View>
              <View style={styles.tips}>
                {photoGuideTips.map(tip => (
                  <View key={tip} style={styles.tipRow}>
                    <View style={styles.tipDot} />
                    <Text style={styles.tip}>{tip}</Text>
                  </View>
                ))}
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.avoidRail}
              accessibilityLabel="Photos to avoid">
              {avoidExamples.map(example => (
                <View key={example.label} style={styles.avoidCard}>
                  <View style={styles.avoidPhoto}>
                    <Image accessible accessibilityLabel={example.accessibilityLabel} source={example.source} style={styles.guideImage} />
                    <View style={[styles.badge, styles.avoidBadge]}><X size={13} color="#fff" /></View>
                  </View>
                  <Text style={styles.avoidLabel}>{example.label}</Text>
                </View>
              ))}
            </ScrollView>
          </ScrollView>

          <View style={styles.footer}>
            <Text style={styles.privacyNote}>Photos are deleted after processing</Text>
            <Button title="Create Avatar" onPress={() => { if (photo) onPhotosUploaded({ front: photo }); }}
              disabled={!photo} variant={photo ? 'primary' : 'secondary'} />
          </View>

          {showImagePicker && (
            <BlurView intensity={95} style={styles.pickerOverlay} accessibilityViewIsModal>
              <View style={styles.pickerModal}>
                <View style={styles.pickerHeader}>
                  <Heading style={styles.pickerTitle}>Add photo</Heading>
                  <TouchableOpacity style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close photo options"
                    onPress={() => setShowImagePicker(false)}>
                    <X size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Take Photo" style={styles.pickerOption}
                  onPress={() => handlePhotoSelection('camera')}>
                  <Camera size={22} color={colors.primary} />
                  <Text style={styles.pickerOptionTitle}>Take Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Choose from Gallery" style={styles.pickerOption}
                  onPress={() => handlePhotoSelection('gallery')}>
                  <Upload size={22} color={colors.primary} />
                  <Text style={styles.pickerOptionTitle}>Choose from Gallery</Text>
                </TouchableOpacity>
              </View>
            </BlurView>
          )}

          <PhotoCropScreen visible={cropDraft !== null} imageUri={cropDraft}
            onCancel={() => setCropDraft(null)} onConfirm={handleCropConfirmed} />
        </SafeAreaView>
      </EdgeSwipeBack>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background.main },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border.light,
  },
  closeButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: colors.background.off,
    justifyContent: 'center', alignItems: 'center',
  },
  headerSpacer: { width: 44 },
  title: { fontSize: 20, fontWeight: '600', color: colors.text.primary },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 22, gap: 14 },
  photoSlot: { height: 192, borderRadius: 16, overflow: 'hidden', backgroundColor: '#F1F0EC', borderWidth: 1, borderColor: colors.border.light },
  slotButton: { flex: 1 },
  slotExamples: { flexDirection: 'row', justifyContent: 'center', flex: 1 },
  slotExample: { width: '50%', height: '100%', opacity: 0.48 },
  slotOverlay: {
    ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center',
    gap: 7, backgroundColor: 'rgba(255,255,255,0.28)',
  },
  plusIcon: { width: 45, height: 45, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background.main },
  slotTitle: { color: colors.text.primary, fontSize: 16, fontWeight: '700' },
  uploadedPhoto: { width: '100%', height: '100%' },
  removeButton: {
    position: 'absolute', top: 8, right: 8, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.65)',
  },
  guideTitle: { fontSize: 19, fontWeight: '700', color: colors.text.primary },
  goodGuide: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  goodExamples: { flexDirection: 'row', gap: 6, flexShrink: 0 },
  goodCard: { width: 88, aspectRatio: 2 / 3, borderRadius: 8, overflow: 'hidden', backgroundColor: '#F1F0EC' },
  compactGoodCard: { width: 62 },
  guideImage: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute', top: 5, left: 5, width: 22, height: 22, borderRadius: 11,
    justifyContent: 'center', alignItems: 'center',
  },
  goodBadge: { backgroundColor: '#216749' },
  avoidBadge: { backgroundColor: '#A83532' },
  tips: { flex: 1, gap: 6 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  tipDot: { width: 4, height: 4, marginTop: 7, borderRadius: 2, backgroundColor: colors.textSecondary },
  tip: { flex: 1, fontSize: 13, lineHeight: 17, color: colors.text.primary },
  avoidRail: { gap: 10 },
  avoidCard: { width: 88, gap: 5 },
  avoidPhoto: { aspectRatio: 2 / 3, borderRadius: 8, overflow: 'hidden', backgroundColor: '#F1F0EC' },
  avoidLabel: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: colors.text.primary },
  footer: { paddingHorizontal: 20, paddingTop: 9, paddingBottom: 5, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border.light },
  privacyNote: { fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
  pickerOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center' },
  pickerModal: { width: '88%', maxWidth: 380, backgroundColor: colors.background.main, borderRadius: 18, padding: 18, gap: 12 },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pickerTitle: { fontSize: 19, fontWeight: '700', color: colors.text.primary },
  pickerOption: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, padding: 12,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border.light,
  },
  pickerOptionTitle: { fontSize: 15, fontWeight: '600', color: colors.text.primary },
});
