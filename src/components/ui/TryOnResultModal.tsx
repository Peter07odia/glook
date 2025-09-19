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
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  X,
  Download,
  Share2,
  Heart,
  Play,
  RefreshCw,
  Save,
  Video,
  Image as ImageIcon
} from 'lucide-react-native';
import { Video as AVVideo } from 'expo-av';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system';
import { LoadingOverlay } from './FashionLoader';
import { colors } from '../../constants/colors';
import { TryOnResult, virtualTryOnService } from '../../services/virtualTryOnService';
import ModalSwipeBackHandler from '../shared/ModalSwipeBackHandler';
import { Heading, AppText } from './Typography';
import LottieLoader from '../common/LottieLoader';

const { width, height } = Dimensions.get('window');

interface TryOnResultModalProps {
  visible: boolean;
  onClose: (action?: 'dismiss' | 'save' | 'shop') => void;
  tryOnResult: TryOnResult | null;
  onSave?: () => void;
  onShopLook?: () => void;
  onVideoGenerated?: () => void; // Callback to refresh data when video is generated
}

export default function TryOnResultModal({ 
  visible, 
  onClose, 
  tryOnResult,
  onSave,
  onShopLook,
  onVideoGenerated
}: TryOnResultModalProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [videoGenerationProgress, setVideoGenerationProgress] = useState('');
  const [progressPercentage, setProgressPercentage] = useState(0);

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

  const handleBringToLife = async () => {
    if (!tryOnResult?.id) return;

    setIsGeneratingVideo(true);
    setVideoGenerationProgress('Starting video generation...');
    setProgressPercentage(10);

    try {
      const result = await virtualTryOnService.generateVideoForResult(tryOnResult.id);

      if (!result.success) {
        if (result.error === 'VIDEO_ALREADY_EXISTS') {
          Alert.alert('Video Already Exists', 'This try-on result already has a video!');
          return;
        }
        throw new Error(result.message);
      }

      setVideoGenerationProgress('Bringing your try-on to life...');
      setProgressPercentage(50);

      // Poll for completion
      const completedResult = await virtualTryOnService.pollVideoGeneration(tryOnResult.id);

      if (completedResult?.result_video_url) {
        setVideoGenerationProgress('Video ready!');
        setProgressPercentage(100);

        // Wait a moment to show completion
        setTimeout(() => {
          onVideoGenerated?.();
          Alert.alert(
            'Success!',
            'Your try-on has been brought to life! You can now view the video.',
            [{ text: 'Great!', onPress: () => onClose('dismiss') }]
          );
        }, 1000);
      } else {
        throw new Error('Video generation timed out or failed');
      }
    } catch (error) {
      console.error('Video generation error:', error);
      Alert.alert(
        'Video Generation Failed',
        'Sorry, we couldn\'t create a video for your try-on result. Please try again later.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsGeneratingVideo(false);
      setVideoGenerationProgress('');
      setProgressPercentage(0);
    }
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

  // 🔍 DEBUGGING - Modal render conditions with timing info
  console.log('🔍 TryOnResultModal DEBUGGING:', {
    visible,
    hasTryOnResult: !!tryOnResult,
    imageUrl: tryOnResult?.result_image_url?.substring(0, 50) + '...',
    willRender: !!tryOnResult && visible,
    timestamp: new Date().toISOString(),
    propReceived: tryOnResult ? 'YES' : 'NO'
  });
  
  if (!tryOnResult) {
    console.log('❌ TryOnResultModal: No tryOnResult provided, not rendering');
    return null;
  }
  
  if (!tryOnResult.result_image_url) {
    console.log('⚠️ TryOnResultModal: tryOnResult exists but no image URL, not rendering');
    return null;
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
    >
      <StatusBar hidden />
      <ModalSwipeBackHandler enabled={true} threshold={80} onClose={onClose}>
        <View style={styles.container}>
        {/* Full Screen Content - Image or Video */}
        {showVideo && tryOnResult.result_video_url ? (
          <View style={{ position: 'relative' }}>
            <AVVideo
              source={{ uri: tryOnResult.result_video_url }}
              style={styles.fullScreenImage}
              useNativeControls
              resizeMode="contain"
              shouldPlay
              isLooping
            />
            {/* Video icon badge */}
            <View style={styles.videoIconBadge}>
              <Play size={16} color="#fff" fill="#fff" />
            </View>
          </View>
        ) : (
          <Image
            source={{ uri: tryOnResult.result_image_url }}
            style={styles.fullScreenImage}
            resizeMode="contain"
            onLoad={() => console.log('✅ TryOnResultModal: Image loaded successfully:', tryOnResult.result_image_url)}
            onError={(error) => console.error('❌ TryOnResultModal: Image failed to load:', error, 'URL:', tryOnResult.result_image_url)}
          />
        )}

        {/* Close Button */}
        <TouchableOpacity onPress={() => onClose('dismiss')} style={styles.closeButton}>
          <X size={28} color="white" />
        </TouchableOpacity>

        {/* Back to Image Button (when video is playing) */}
        {showVideo && (
          <TouchableOpacity 
            onPress={() => setShowVideo(false)} 
            style={[styles.closeButton, { left: 80 }]}
          >
            <Play size={28} color="white" />
          </TouchableOpacity>
        )}

        {/* Sidebar Action Icons */}
        <View style={styles.sidebarActions}>
          {/* Save Icon */}
          <TouchableOpacity 
            onPress={saveToDevice} 
            style={styles.sidebarButton}
            disabled={isDownloading}
          >
            <Save size={24} color="white" />
          </TouchableOpacity>

          {/* Share Icon */}
          <TouchableOpacity 
            onPress={shareImage} 
            style={styles.sidebarButton}
          >
            <Share2 size={24} color="white" />
          </TouchableOpacity>

          {/* Try Another Outfit Icon */}
          <TouchableOpacity
            onPress={() => onClose('dismiss')}
            style={styles.sidebarButton}
          >
            <RefreshCw size={24} color="white" />
          </TouchableOpacity>

          {/* Video/Bring to Life Icon */}
          <TouchableOpacity 
            onPress={tryOnResult.result_video_url ? () => setShowVideo(!showVideo) : handleBringToLife} 
            style={styles.sidebarButton}
            disabled={isGeneratingVideo}
          >
            {tryOnResult.result_video_url ? (
              showVideo ? <ImageIcon size={24} color="white" /> : <Video size={24} color="white" />
            ) : (
              <Play size={24} color="white" />
            )}
          </TouchableOpacity>
        </View>

        {/* Video Generation Loading Overlay - Consistent with Try-On Animation */}
        {isGeneratingVideo && (
          <View style={styles.loadingOverlay}>
            <LottieLoader
              size={120}
              text="Bringing to life..."
              showProgress={false}
            />
          </View>
        )}
      </View>
      </ModalSwipeBackHandler>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  fullScreenImage: {
    width: width,
    height: height,
    backgroundColor: colors.background.main,
  },
  closeButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 40,
    left: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 20,
    padding: 10,
    zIndex: 100,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  sidebarActions: {
    position: 'absolute',
    right: 20,
    top: '50%',
    transform: [{ translateY: -120 }],
    alignItems: 'center',
    gap: 32,
    zIndex: 10,
  },
  sidebarButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 25,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    width: 50,
    height: 50,
  },
  videoIconBadge: {
    position: 'absolute',
    top: 80,
    left: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 10,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
});

export { TryOnResultModal };