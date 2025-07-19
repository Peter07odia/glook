import React, { useState } from 'react';
import {
  View,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Image,
  Alert,
  Dimensions,
  Share,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { 
  X, 
  Download, 
  Share2, 
  ShoppingBag, 
  Heart, 
  Play,
  MoreVertical
} from 'lucide-react-native';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system';
import { AppText } from './Typography';
import { Button } from './Button';
import { colors } from '../../constants/colors';
import { TryOnResult } from '../../services/virtualTryOnService';

const { width, height } = Dimensions.get('window');

interface TryOnResultModalProps {
  visible: boolean;
  onClose: () => void;
  tryOnResult: TryOnResult | null;
  onSave?: () => void;
  onShopLook?: () => void;
}

export default function TryOnResultModal({ 
  visible, 
  onClose, 
  tryOnResult,
  onSave,
  onShopLook
}: TryOnResultModalProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [showVideo, setShowVideo] = useState(false);

  const requestMediaLibraryPermission = async () => {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Permission Required',
        'Please grant media library permissions to save images.',
        [{ text: 'OK' }]
      );
      return false;
    }
    return true;
  };

  const saveToDevice = async () => {
    if (!tryOnResult?.result_image_url) return;

    const hasPermission = await requestMediaLibraryPermission();
    if (!hasPermission) return;

    setIsDownloading(true);
    try {
      const fileUri = FileSystem.documentDirectory + `tryon_result_${tryOnResult.id}.jpg`;
      const downloadResult = await FileSystem.downloadAsync(
        tryOnResult.result_image_url,
        fileUri
      );

      if (downloadResult.status === 200) {
        await MediaLibrary.saveToLibraryAsync(downloadResult.uri);
        Alert.alert('Success', 'Image saved to your photo library!');
      } else {
        throw new Error('Download failed');
      }
    } catch (error) {
      console.error('Error saving image:', error);
      Alert.alert('Error', 'Failed to save image. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  const shareImage = async () => {
    if (!tryOnResult?.result_image_url) return;

    try {
      const shareOptions = {
        message: 'Check out my virtual try-on result from Colors of Life!',
        url: tryOnResult.result_image_url,
      };

      await Share.share(shareOptions);
    } catch (error) {
      console.error('Error sharing:', error);
      Alert.alert('Error', 'Failed to share. Please try again.');
    }
  };

  const handleShopLook = () => {
    onShopLook?.();
    onClose();
  };

  const handleMore = () => {
    Alert.alert(
      'More Options',
      'Choose an option:',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Report Issue', onPress: () => console.log('Report Issue') },
        { text: 'View Details', onPress: () => console.log('View Details') },
        { text: 'Delete Result', style: 'destructive', onPress: () => console.log('Delete') },
      ]
    );
  };

  if (!tryOnResult) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerButton}>
            <X size={24} color={colors.text.primary} />
          </TouchableOpacity>
          <AppText variant="h3" style={styles.title}>
            Try-On Result
          </AppText>
          <TouchableOpacity onPress={handleMore} style={styles.headerButton}>
            <MoreVertical size={24} color={colors.text.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.imageContainer}>
            <Image 
              source={{ uri: tryOnResult.result_image_url }} 
              style={styles.resultImage}
              resizeMode="contain"
            />

            {/* Video play button if video exists */}
            {tryOnResult.result_video_url && (
              <TouchableOpacity 
                style={styles.videoPlayButton}
                onPress={() => setShowVideo(true)}
              >
                <Play size={24} color="white" fill="white" />
              </TouchableOpacity>
            )}
          </View>

          {/* Action Buttons */}
          <View style={styles.actionButtons}>
            <Button
              title={isDownloading ? 'Saving...' : 'Save to Device'}
              variant="outline"
              onPress={saveToDevice}
              disabled={isDownloading}
              style={styles.actionButton}
              leftIcon={<Download size={18} color={colors.primary} />}
            />
            
            <Button
              title="Share"
              variant="outline"
              onPress={shareImage}
              style={styles.actionButton}
              leftIcon={<Share2 size={18} color={colors.primary} />}
            />
          </View>

          <View style={styles.primaryActions}>
            <Button
              title="Shop the Look"
              variant="primary"
              onPress={handleShopLook}
              style={styles.shopButton}
              leftIcon={<ShoppingBag size={18} color="white" />}
            />
            
            <Button
              title="Save to Favorites"
              variant="secondary"
              onPress={onSave}
              style={styles.saveButton}
              leftIcon={<Heart size={18} color={colors.primary} />}
            />
          </View>

        </ScrollView>
        
        <View style={styles.footer}>
          <AppText variant="small" color="secondary" style={styles.footerText}>
            Share your virtual try-on results with friends and find similar items to shop!
          </AppText>
        </View>
      </SafeAreaView>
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
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.background.off,
  },
  headerButton: {
    padding: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  imageContainer: {
    position: 'relative',
    alignSelf: 'center',
    marginBottom: 24,
    backgroundColor: colors.background.off,
    borderRadius: 12,
    overflow: 'hidden',
  },
  resultImage: {
    width: width * 0.9,
    height: width * 1.1,
    backgroundColor: colors.background.off,
  },
  videoPlayButton: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    borderRadius: 24,
    padding: 12,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  actionButton: {
    flex: 1,
  },
  primaryActions: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  shopButton: {
    flex: 1,
  },
  saveButton: {
    flex: 1,
  },
  footer: {
    padding: 16,
    alignItems: 'center',
  },
  footerText: {
    textAlign: 'center',
    fontSize: 12,
  },
});

export { TryOnResultModal };