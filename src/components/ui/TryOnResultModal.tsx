import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  FlatList,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import {
  X,
  Share2,
  Play,
  Save,
  Image as ImageIcon,
  Wand2,
  Trash2
} from 'lucide-react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ResizeMode, Video as AVVideo } from 'expo-av';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system/legacy'; // Using legacy API for downloadAsync
import { Image as ExpoImage } from 'expo-image';
import { colors } from '../../constants/colors';
import { getPoseLabel } from '../../constants/poses';
import { toThumbnailUrl } from '../../lib/imageThumbnail';
import { TryOnResult, TryOnVariation, virtualTryOnService } from '../../services/virtualTryOnService';
import ModalSwipeBackHandler from '../shared/ModalSwipeBackHandler';
import { AppText } from './Typography';
import ZoomableImage from './ZoomableImage';

const { width, height } = Dimensions.get('window');

type GalleryItem = {
  key: string;
  imageUrl: string;
  variationType: 'base' | 'pose' | 'scene' | 'color' | 'look';
  variationValue: string | null;
  metadata?: Record<string, any> | null;
  createdAt: string;
  isVideoSource?: boolean;
};

interface TryOnResultModalProps {
  visible: boolean;
  onClose: (action?: 'dismiss' | 'save' | 'shop') => void;
  tryOnResult: TryOnResult | null;
  isLoading?: boolean;
  onSave?: () => void;
  onShopLook?: () => void;
  // Retained as optional no-ops for callers; video generation moved to the
  // Try On canvas, so the modal no longer triggers these.
  onVideoGenerated?: () => void;
  // selectedImageUrl is the variation the user is currently viewing in the
  // carousel, so the canvas can open on that exact look instead of the base.
  onReturnToCanvas?: (result: TryOnResult, selectedImageUrl?: string | null) => void;
  onDelete?: (result: TryOnResult) => void; // NEW: Delete try-on result
  onUpgrade?: () => void;
  // Vertical swipe (up = next, down = previous) pages through the profile
  // grid without closing the modal; horizontal swipes stay on variations.
  onNavigateLook?: (direction: 1 | -1) => void;
  lookPosition?: { current: number; total: number } | null;
  // Base images of the adjacent looks, rendered as offscreen previews that
  // slide in with the finger during a vertical drag. Null at list boundaries.
  previousLookImageUrl?: string | null;
  nextLookImageUrl?: string | null;
}

export default function TryOnResultModal({
  visible,
  onClose,
  tryOnResult,
  isLoading = false,
  onSave,
  onShopLook,
  onReturnToCanvas,
  onDelete,
  onNavigateLook,
  lookPosition,
  previousLookImageUrl,
  nextLookImageUrl,
}: TryOnResultModalProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  // Tapping the photo or video hides every button for a clean view; the next tap brings them back.
  const [controlsHidden, setControlsHidden] = useState(false);
  const toggleControls = useCallback(() => setControlsHidden(hidden => !hidden), []);
  const flatListRef = useRef<FlatList<GalleryItem>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const showChrome = !isZoomed && !controlsHidden;
  const [showActions, setShowActions] = useState(false);

  const sortedVariations = useMemo(() => {
    const variations = tryOnResult?.profile_gallery_variations ?? tryOnResult?.variations ?? [];
    if (!variations.length) {
      return [] as TryOnVariation[];
    }
    return [...variations].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [tryOnResult?.profile_gallery_variations, tryOnResult?.variations]);

  const galleryItems = useMemo<GalleryItem[]>(() => {
    if (!tryOnResult) {
      return [];
    }

    const items: GalleryItem[] = [];
    const variationsToUse = [...sortedVariations];
    const hasBase = variationsToUse.some(variation => variation.variation_type === 'base');
    const baseMetadata = (tryOnResult.processing_metadata ?? {}) as Record<string, any>;
    const videoVariationId = baseMetadata?.video_variation_id ?? null;
    const videoImageUrl = baseMetadata?.video_variation_image_url ?? null;
    const hasVideo = Boolean(tryOnResult.result_video_url);

    if (!hasBase && tryOnResult.result_image_url) {
      variationsToUse.unshift({
        id: `base-${tryOnResult.id}`,
        user_id: tryOnResult.user_id,
        tryon_result_id: tryOnResult.id,
        variation_type: 'base',
        variation_value: 'Original',
        image_url: tryOnResult.result_image_url,
        metadata: null,
        created_at: tryOnResult.created_at,
      });
    }

    if (!variationsToUse.length && tryOnResult.result_image_url) {
      variationsToUse.push({
        id: `base-${tryOnResult.id}`,
        user_id: tryOnResult.user_id,
        tryon_result_id: tryOnResult.id,
        variation_type: 'base',
        variation_value: 'Original',
        image_url: tryOnResult.result_image_url,
        metadata: null,
        created_at: tryOnResult.created_at,
      });
    }

    variationsToUse.forEach(variation => {
      if (!variation.image_url) {
        return;
      }

      const matchesVideoId = Boolean(videoVariationId) && (
        variation.id === videoVariationId ||
        (variation.metadata as Record<string, unknown>)?.sourceVariationId === videoVariationId
      );
      const matchesVideoImage = !videoVariationId && Boolean(videoImageUrl) && variation.image_url === videoImageUrl;
      const isDefaultBase = !videoVariationId && !videoImageUrl && variation.variation_type === 'base';

      items.push({
        key: variation.id,
        imageUrl: variation.image_url,
        variationType: variation.variation_type,
        variationValue: variation.variation_value ?? null,
        metadata: variation.metadata ?? null,
        createdAt: variation.created_at,
        isVideoSource: hasVideo && (matchesVideoId || matchesVideoImage || isDefaultBase),
      });
    });

    return items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [sortedVariations, tryOnResult]);

  const activeItem = galleryItems.length > 0
    ? galleryItems[Math.min(activeIndex, galleryItems.length - 1)]
    : undefined;

  const activeItemIsVideoSource = Boolean(activeItem?.isVideoSource);
  const activeImageUrl = activeItem?.imageUrl ?? tryOnResult?.result_image_url ?? null;
  const activeColorHex = activeItem?.variationType === 'color'
    ? (activeItem.metadata?.colorHex ?? activeItem.variationValue ?? undefined)
    : undefined;
  const activeVariationId = useMemo(() => {
    if (!tryOnResult || !activeItem) {
      return null;
    }

    const sourceVariationId = activeItem.metadata?.sourceVariationId;
    if (typeof sourceVariationId === 'string' && sourceVariationId.length > 0) {
      return sourceVariationId;
    }

    const directMatch = tryOnResult.variations?.find(variation => variation.id === activeItem.key);
    if (directMatch) {
      return directMatch.id;
    }

    if (activeItem.variationType === 'base') {
      return tryOnResult.variations?.find(variation => variation.variation_type === 'base')?.id ?? null;
    }

    return null;
  }, [activeItem, tryOnResult?.variations]);

  const videoMetadata = useMemo(() => {
    const metadata = (tryOnResult?.processing_metadata ?? {}) as Record<string, any>;
    return {
      variationId: metadata?.video_variation_id ?? null,
      variationType: metadata?.video_variation_type ?? null,
    };
  }, [tryOnResult?.processing_metadata]);

  const videoVariationId = videoMetadata.variationId;
  const canShowVideo = Boolean(tryOnResult?.result_video_url) && (!videoVariationId || activeVariationId === videoVariationId);

  // Vertical drag offset for the whole page. The current look tracks the
  // finger while the neighbor preview slides in; on release it either
  // animates off (then commits the navigation) or springs back. dragY is
  // reset to 0 only after the new look has rendered, so the preview keeps
  // covering the screen during the data swap.
  const dragY = useSharedValue(0);
  const hasPrevLook = Boolean(previousLookImageUrl);
  const hasNextLook = Boolean(nextLookImageUrl);

  const commitLookNavigation = useCallback((direction: 1 | -1) => {
    onNavigateLook?.(direction);
  }, [onNavigateLook]);

  // failOffsetX hands clearly horizontal drags to the variation carousel and
  // the edge swipe-back; activeOffsetY claims only decisive vertical drags.
  const lookSwipeGesture = useMemo(() =>
    Gesture.Pan()
      .enabled(Boolean(onNavigateLook) && !isZoomed)
      .maxPointers(1)
      .activeOffsetY([-24, 24])
      .failOffsetX([-16, 16])
      .onUpdate((event) => {
        const towardMissingNeighbor =
          (event.translationY < 0 && !hasNextLook) ||
          (event.translationY > 0 && !hasPrevLook);
        // Rubber-band resistance at the ends of the list.
        dragY.value = towardMissingNeighbor ? event.translationY * 0.2 : event.translationY;
      })
      .onEnd((event) => {
        const goNext = hasNextLook && (event.translationY <= -height * 0.18 || event.velocityY <= -800);
        const goPrev = hasPrevLook && (event.translationY >= height * 0.18 || event.velocityY >= 800);
        if (goNext) {
          dragY.value = withTiming(-height, { duration: 200 }, () => {
            runOnJS(commitLookNavigation)(1);
          });
        } else if (goPrev) {
          dragY.value = withTiming(height, { duration: 200 }, () => {
            runOnJS(commitLookNavigation)(-1);
          });
        } else {
          dragY.value = withSpring(0, { damping: 20, stiffness: 180 });
        }
      }),
  [onNavigateLook, isZoomed, hasPrevLook, hasNextLook, dragY, commitLookNavigation]);

  const dragContentStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }],
  }));
  const prevPreviewStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value - height }],
  }));
  const nextPreviewStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value + height }],
  }));

  const getVariationLabel = (item?: GalleryItem) => {
    if (!item) return '';
    if (typeof item.metadata?.label === 'string' && item.metadata.label.trim().length > 0) {
      return item.metadata.label;
    }
    switch (item.variationType) {
      case 'look':
        return item.variationValue ? `Look: ${item.variationValue}` : 'Updated look';
      case 'pose':
        return item.variationValue ? `Pose: ${getPoseLabel(item.variationValue)}` : 'Pose variation';
      case 'scene':
        return item.variationValue ? `Scene: ${item.variationValue}` : 'Scene variation';
      case 'color':
        if (item.metadata?.colorName) {
          return `Color: ${item.metadata.colorName}`;
        }
        if (item.variationValue) {
          return `Color: ${item.variationValue}`;
        }
        return 'Color variation';
      default:
        return 'Original look';
    }
  };

  useEffect(() => {
    setActiveIndex(0);
    setIsZoomed(false);
    setShowActions(false);
    // Runs after the new look committed, so the preview → content handoff is
    // seamless (both show the new look's base image at this point).
    dragY.value = 0;
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [tryOnResult?.id, visible]);

  // Warm the disk/memory cache for every slide as soon as the modal opens so
  // horizontal swipes reveal the neighbor image instead of a blank frame.
  useEffect(() => {
    if (!visible || galleryItems.length === 0) {
      return;
    }
    const urls = galleryItems.map(item => item.imageUrl).filter(Boolean);
    if (urls.length > 0) {
      ExpoImage.prefetch(urls, { cachePolicy: 'memory-disk' }).catch(() => {
        // Best-effort warm-up; the slide's own <Image> will still load it.
      });
    }
  }, [visible, galleryItems]);

  useEffect(() => {
    if (!visible) {
      setShowVideo(false);
    }
    setControlsHidden(false);
  }, [visible]);

  useEffect(() => {
    if (visible) {
      setShowVideo(false);
    }
  }, [tryOnResult?.id, visible]);

  const requestMediaLibraryPermission = async () => {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Permission Required',
        'Please grant media library permissions to save images and videos.',
        [{ text: 'OK' }]
      );
      return false;
    }
    return true;
  };

  const saveToDevice = async () => {
    // Determine if we're saving video or image based on current view
    const isVideoView = showVideo && canShowVideo;
    const mediaUrl = isVideoView ? tryOnResult?.result_video_url : activeImageUrl;
    const mediaType = isVideoView ? 'video' : 'image';
    const fileExtension = isVideoView ? 'mp4' : 'jpg';

    if (!mediaUrl) {
      Alert.alert('Error', `No ${mediaType} available to save.`);
      return;
    }

    const hasPermission = await requestMediaLibraryPermission();
    if (!hasPermission) return;

    setIsDownloading(true);
    try {
      const filenameSuffix = isVideoView ? 'video' : activeItem?.variationType ?? 'image';
      const fileUri = FileSystem.documentDirectory + `tryon_result_${tryOnResult.id}_${filenameSuffix}.${fileExtension}`;
      console.log(`💾 Downloading ${mediaType}:`, { mediaUrl, fileUri });

      const downloadResult = await FileSystem.downloadAsync(
        mediaUrl,
        fileUri
      );

      if (downloadResult.status === 200) {
        await MediaLibrary.saveToLibraryAsync(downloadResult.uri);
        Alert.alert('Success', `${mediaType === 'video' ? 'Video' : 'Image'} saved to your photo library!`);
      } else {
        throw new Error('Download failed');
      }
    } catch (error) {
      console.error(`Error saving ${mediaType}:`, error);
      Alert.alert('Error', `Failed to save ${mediaType}. Please try again.`);
    } finally {
      setIsDownloading(false);
    }
  };

  const shareImage = async () => {
    const isVideoView = showVideo && canShowVideo;
    const mediaUrl = isVideoView ? tryOnResult?.result_video_url : activeImageUrl;
    const mediaType = isVideoView ? 'video' : 'image';

    if (!mediaUrl) {
      Alert.alert('Error', `No ${mediaType} available to share.`);
      return;
    }

    try {
      const shareOptions = {
        message: `Check out my virtual try-on ${mediaType} from Glook!`,
        url: mediaUrl,
      };

      await Share.share(shareOptions);
    } catch (error) {
      console.error(`Error sharing ${mediaType}:`, error);
      Alert.alert('Error', `Failed to share ${mediaType}. Please try again.`);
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
    return (
      <Modal
        visible={visible}
        animationType="slide"
        presentationStyle="fullScreen"
      >
        <StatusBar hidden />
        <ModalSwipeBackHandler enabled={true} threshold={80} edgeActivationWidth={40} onClose={onClose}>
          <View style={styles.loadingOnlyContainer}>
            {isLoading ? (
              <View style={styles.inlineLoader}>
                <ActivityIndicator size="large" color={colors.primary} />
                <AppText style={styles.loaderText}>Loading your look...</AppText>
              </View>
            ) : (
              <View style={styles.inlineLoader}>
                <AppText style={styles.loaderText}>Try-on result unavailable.</AppText>
                <TouchableOpacity style={styles.loaderButton} onPress={() => onClose('dismiss')}>
                  <AppText style={styles.loaderButtonText}>Close</AppText>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ModalSwipeBackHandler>
      </Modal>
    );
  }
  
  if (!tryOnResult.result_image_url && galleryItems.length === 0) {
    console.log('⚠️ TryOnResultModal: tryOnResult exists but no images available, not rendering');
    return null;
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
    >
      <StatusBar hidden />
      <ModalSwipeBackHandler enabled={true} threshold={80} edgeActivationWidth={40} onClose={onClose}>
        <GestureDetector gesture={lookSwipeGesture}>
        <View style={styles.container}>
        {previousLookImageUrl ? (
          <Animated.View pointerEvents="none" style={[styles.lookPreview, prevPreviewStyle]}>
            <ExpoImage
              source={{ uri: previousLookImageUrl }}
              placeholder={{ uri: toThumbnailUrl(previousLookImageUrl, 300, 400) ?? undefined }}
              placeholderContentFit="contain"
              contentFit="contain"
              cachePolicy="memory-disk"
              style={styles.lookPreviewImage}
            />
          </Animated.View>
        ) : null}
        {nextLookImageUrl ? (
          <Animated.View pointerEvents="none" style={[styles.lookPreview, nextPreviewStyle]}>
            <ExpoImage
              source={{ uri: nextLookImageUrl }}
              placeholder={{ uri: toThumbnailUrl(nextLookImageUrl, 300, 400) ?? undefined }}
              placeholderContentFit="contain"
              contentFit="contain"
              cachePolicy="memory-disk"
              style={styles.lookPreviewImage}
            />
          </Animated.View>
        ) : null}
        <Animated.View style={[styles.dragContent, dragContentStyle]}>
        {/* Full Screen Content - Image Carousel */}
        <View style={styles.mediaContainer}>
          <FlatList
            ref={flatListRef}
          data={galleryItems}
          keyExtractor={(item) => item.key}
          // The video lives inside its own slide (not on top of the list), so
          // swiping left/right keeps working while it plays. "Video" is a
          // preference: slides without a video show their photo, and swiping
          // back to the video's slide plays it again.
          extraData={`${showVideo}-${controlsHidden}-${activeItem?.key ?? ''}`}
          renderItem={({ item }) => {
            const playsVideo = showVideo && Boolean(tryOnResult?.result_video_url) && item.isVideoSource;
            const isActiveSlide = item.key === activeItem?.key;
            return (
              <View style={styles.fullScreenImageWrapper}>
                {playsVideo ? (
                  <Pressable
                    style={styles.videoSlide}
                    onPress={toggleControls}
                    accessibilityRole="button"
                    accessibilityLabel={controlsHidden ? 'Show controls' : 'Hide controls'}
                    testID="result-video-surface"
                  >
                    <AVVideo
                      source={{ uri: tryOnResult?.result_video_url as string }}
                      style={styles.fullScreenVideo}
                      useNativeControls={false}
                      resizeMode={ResizeMode.CONTAIN}
                      shouldPlay={isActiveSlide}
                      isLooping
                      isMuted
                    />
                  </Pressable>
                ) : (
                  <ZoomableImage
                    uri={item.imageUrl}
                    width={width}
                    height={height}
                    resizeMode="contain"
                    placeholderUri={toThumbnailUrl(item.imageUrl, 300, 400)}
                    onZoomChange={setIsZoomed}
                    onSingleTap={toggleControls}
                    resetKey={`${item.key}-${activeIndex}-${visible ? 'open' : 'closed'}`}
                    onLoad={() => console.log('✅ TryOnResultModal: Image loaded successfully:', item.imageUrl)}
                    onError={(error) => console.error('❌ TryOnResultModal: Image failed to load:', error, 'URL:', item.imageUrl)}
                  />
                )}
              </View>
            );
          }}
            horizontal
            pagingEnabled
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            windowSize={3}
            snapToInterval={width}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            scrollEnabled={!isZoomed}
            bounces={false}
            getItemLayout={(_data, index) => ({ length: width, offset: width * index, index })}
            onMomentumScrollEnd={(event) => {
              const nextIndex = Math.round(event.nativeEvent.contentOffset.x / width);
              setActiveIndex(nextIndex);
            }}
            style={styles.galleryList}
            ListEmptyComponent={() => (
              <View style={styles.emptyGalleryContainer}>
                <AppText style={styles.emptyGalleryText}>No try-on image available.</AppText>
              </View>
            )}
          />
        </View>

        {showChrome && activeItem && (
          <View style={styles.galleryInfoBadge}>
            {activeColorHex && (
              <View style={[styles.colorSwatchIndicator, { backgroundColor: activeColorHex }]} />
            )}
            <AppText style={styles.galleryInfoText}>{getVariationLabel(activeItem)}</AppText>
          </View>
        )}

        {showChrome && galleryItems.length > 1 && (
          <View style={styles.galleryDots}>
            {galleryItems.map((item, index) => (
              <TouchableOpacity
                key={item.key}
                style={[
                  styles.galleryDot,
                  index === activeIndex && styles.galleryDotActive,
                ]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => {
                  try {
                    flatListRef.current?.scrollToIndex({ index, animated: true });
                  } catch (error) {
                    console.error('Failed to scroll gallery to index:', index, error);
                    flatListRef.current?.scrollToOffset({ offset: width * index, animated: true });
                  }
                  setActiveIndex(index);
                }}
              />
            ))}
          </View>
        )}

        {/* Look position counter (swipe up/down to change looks) */}
        {showChrome && lookPosition && lookPosition.total > 1 && (
          <View style={styles.lookCounterBadge}>
            <AppText style={styles.lookCounterText}>
              {lookPosition.current} / {lookPosition.total}
            </AppText>
          </View>
        )}

        {/* Close Button */}
        {showChrome && (
          <TouchableOpacity onPress={() => onClose('dismiss')} style={styles.closeButton}>
            <X size={28} color="white" />
          </TouchableOpacity>
        )}

        {/* Photo | Video switch: shown whenever this look has a video, so the
            photo is always one tap away (the old white icon was invisible on
            the white video background). */}
        {showChrome && canShowVideo && activeItemIsVideoSource && (
          <View style={styles.mediaSwitch} accessibilityRole="tablist" testID="result-media-switch">
            <TouchableOpacity
              style={[styles.mediaSwitchOption, !showVideo && styles.mediaSwitchOptionActive]}
              onPress={() => setShowVideo(false)}
              accessibilityRole="tab"
              accessibilityState={{ selected: !showVideo }}
              accessibilityLabel="Show photo"
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            >
              <ImageIcon size={14} color={!showVideo ? '#111111' : '#FFFFFF'} />
              <AppText style={[styles.mediaSwitchText, !showVideo && styles.mediaSwitchTextActive]}>Photo</AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.mediaSwitchOption, showVideo && styles.mediaSwitchOptionActive]}
              onPress={() => setShowVideo(true)}
              accessibilityRole="tab"
              accessibilityState={{ selected: showVideo }}
              accessibilityLabel="Show video"
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            >
              <Play size={12} color={showVideo ? '#111111' : '#FFFFFF'} fill={showVideo ? '#111111' : '#FFFFFF'} />
              <AppText style={[styles.mediaSwitchText, showVideo && styles.mediaSwitchTextActive]}>Video</AppText>
            </TouchableOpacity>
          </View>
        )}

        {/* Three-dot toggle button (top right) */}
        {showChrome && (
          <TouchableOpacity
            onPress={() => setShowActions(prev => !prev)}
            style={styles.menuToggleButton}
            activeOpacity={0.8}
          >
            <View style={styles.menuDot} />
            <View style={styles.menuDot} />
            <View style={styles.menuDot} />
          </TouchableOpacity>
        )}

        {/* Sidebar Action Icons - hidden until revealed */}
        {showChrome && showActions && (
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

            {/* Delete Icon */}
            <TouchableOpacity
              onPress={() => {
                if (tryOnResult && onDelete) {
                  onDelete(tryOnResult);
                }
              }}
              style={[styles.sidebarButton, styles.deleteButton]}
              disabled={!onDelete}
            >
              <Trash2 size={24} color="#EF4444" />
            </TouchableOpacity>

            {/* Edit in canvas */}
            <TouchableOpacity
              onPress={() => {
                if (tryOnResult && onReturnToCanvas) {
                  // Pass the variation currently shown in the carousel so the
                  // canvas opens on that exact pose/scene/color/video source.
                  onReturnToCanvas(tryOnResult, activeImageUrl);
                  onClose('dismiss');
                }
              }}
              style={styles.sidebarButton}
              disabled={!onReturnToCanvas}
            >
              <Wand2 size={24} color="white" />
            </TouchableOpacity>
          </View>
        )}

      </Animated.View>
      </View>
      </GestureDetector>
      </ModalSwipeBackHandler>
    </Modal>
  );
}

const styles = StyleSheet.create({
  loadingOnlyContainer: {
    flex: 1,
    backgroundColor: colors.background.main,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  inlineLoader: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderText: {
    color: colors.text.primary,
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
  },
  loaderButton: {
    marginTop: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  loaderButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  dragContent: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  lookPreview: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.background.main,
    justifyContent: 'center',
  },
  lookPreviewImage: {
    height,
    width,
  },
  mediaContainer: {
    position: 'relative',
    width,
    height,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenImageWrapper: {
    width,
    height,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.main,
  },
  fullScreenImage: {
    width,
    height,
    backgroundColor: colors.background.main,
  },
  galleryList: {
    flexGrow: 0,
  },
  emptyGalleryContainer: {
    width,
    height,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyGalleryText: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 16,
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
  menuToggleButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 40,
    right: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 20,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    zIndex: 100,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  menuDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'white',
  },
  lookCounterBadge: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 68 : 48,
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 14,
    paddingVertical: 4,
    paddingHorizontal: 12,
    zIndex: 100,
  },
  lookCounterText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  sidebarActions: {
    position: 'absolute',
    right: 20,
    top: '50%',
    transform: [{ translateY: -120 }],
    alignItems: 'center',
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
    marginBottom: 24,
  },
  deleteButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)', // Red tint for destructive action
  },
  videoSlide: {
    width,
    height,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background.main,
  },
  // Try-on videos are 9:16; sizing to that shape avoids black letterbox bands.
  fullScreenVideo: {
    width,
    height: Math.min(height, (width * 16) / 9),
    backgroundColor: colors.background.main,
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
  mediaSwitch: {
    position: 'absolute',
    bottom: 132,
    alignSelf: 'center',
    flexDirection: 'row',
    padding: 4,
    borderRadius: 22,
    backgroundColor: 'rgba(17, 17, 17, 0.72)',
    zIndex: 20,
  },
  mediaSwitchOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  mediaSwitchOptionActive: {
    backgroundColor: '#FFFFFF',
  },
  mediaSwitchText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  mediaSwitchTextActive: {
    color: '#111111',
  },
  galleryInfoBadge: {
    position: 'absolute',
    bottom: 80,
    left: 20,
    right: 20,
    borderRadius: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  galleryInfoText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  colorSwatchIndicator: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.8)',
    marginRight: 10,
  },
  galleryDots: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    flexDirection: 'row',
    zIndex: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
  galleryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    marginHorizontal: 4,
  },
  galleryDotActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
});

export { TryOnResultModal };
