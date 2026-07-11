import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { colors } from '../../constants/colors';
import {
  clampTranslation,
  computeCropRect,
  getCoverScale,
  type Size,
} from './photoCropGeometry';

const SPRING_CONFIG = { damping: 15, stiffness: 150, mass: 0.5 };
const MAX_SCALE = 4;

// Fixed 3:4 crop window sized to the screen with room for the header/footer.
const screen = Dimensions.get('window');
const CROP_WIDTH = Math.min(screen.width - 48, ((screen.height - 280) * 3) / 4);
const CROP_WINDOW: Size = { width: CROP_WIDTH, height: (CROP_WIDTH * 4) / 3 };

interface PhotoCropScreenProps {
  visible: boolean;
  imageUri: string | null;
  onCancel: () => void;
  onConfirm: (croppedUri: string) => void;
}

/**
 * Pan/pinch crop step for avatar photos. Keeps a fixed 3:4 window on both
 * platforms (the native iOS picker editor only offers square, which chops
 * head/legs off full-body shots).
 */
export function PhotoCropScreen({ visible, imageUri, onCancel, onConfirm }: PhotoCropScreenProps) {
  const [imageSize, setImageSize] = useState<Size | null>(null);
  const [isCropping, setIsCropping] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  useEffect(() => {
    setImageSize(null);
    scale.value = 1;
    savedScale.value = 1;
    translateX.value = 0;
    translateY.value = 0;
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
    if (!imageUri) {
      return;
    }
    let stale = false;
    Image.getSize(
      imageUri,
      (width, height) => {
        if (!stale) {
          setImageSize({ width, height });
        }
      },
      () => {
        if (!stale) {
          // Without dimensions we cannot crop; let the user keep the original.
          setImageSize(null);
        }
      }
    );
    return () => {
      stale = true;
    };
    // Shared values are stable refs; only the uri drives this reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUri]);

  const clampCurrent = (tx: number, ty: number, s: number) => {
    'worklet';
    if (!imageSize) {
      return { x: 0, y: 0 };
    }
    return clampTranslation(
      { scale: s, translateX: tx, translateY: ty },
      imageSize,
      CROP_WINDOW
    );
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(Math.max(savedScale.value * e.scale, 1), MAX_SCALE);
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      const c = clampCurrent(translateX.value, translateY.value, scale.value);
      translateX.value = withSpring(c.x, SPRING_CONFIG);
      translateY.value = withSpring(c.y, SPRING_CONFIG);
      savedTranslateX.value = c.x;
      savedTranslateY.value = c.y;
    });

  const pan = Gesture.Pan()
    .maxPointers(2)
    .onUpdate((e) => {
      const c = clampCurrent(
        savedTranslateX.value + e.translationX,
        savedTranslateY.value + e.translationY,
        scale.value
      );
      translateX.value = c.x;
      translateY.value = c.y;
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const composedGesture = Gesture.Simultaneous(pinch, pan);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ] as const,
  }));

  const handleConfirm = async () => {
    if (!imageUri || isCropping) {
      return;
    }
    if (!imageSize) {
      // Dimensions unavailable; pass the original through rather than block.
      onConfirm(imageUri);
      return;
    }
    setIsCropping(true);
    try {
      const rect = computeCropRect(
        {
          scale: scale.value,
          translateX: translateX.value,
          translateY: translateY.value,
        },
        imageSize,
        CROP_WINDOW
      );
      const result = await manipulateAsync(imageUri, [{ crop: rect }], {
        compress: 0.9,
        format: SaveFormat.JPEG,
      });
      onConfirm(result.uri);
    } catch (error) {
      console.warn('Photo crop failed, using original image:', error);
      onConfirm(imageUri);
    } finally {
      setIsCropping(false);
    }
  };

  // Base display size: image cover-fit to the crop window at scale 1.
  const coverScale = imageSize ? getCoverScale(imageSize, CROP_WINDOW) : 1;
  const displaySize = imageSize
    ? {
        width: imageSize.width * coverScale,
        height: imageSize.height * coverScale,
      }
    : CROP_WINDOW;

  return (
    <Modal
      testID="photo-crop-modal"
      visible={visible}
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.container}>
        <Text style={styles.title}>Adjust Your Photo</Text>
        <Text style={styles.subtitle}>Drag and pinch to fit yourself in the frame</Text>

        <View style={styles.cropArea}>
          <GestureDetector gesture={composedGesture}>
            <View
              style={[styles.cropWindow, { width: CROP_WINDOW.width, height: CROP_WINDOW.height }]}
            >
              {imageUri ? (
                <Animated.View style={animatedStyle}>
                  <Image
                    source={{ uri: imageUri }}
                    style={{ width: displaySize.width, height: displaySize.height }}
                    resizeMode="cover"
                  />
                </Animated.View>
              ) : null}
            </View>
          </GestureDetector>
        </View>

        <View style={styles.footer}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Cancel cropping"
            style={styles.cancelButton}
            activeOpacity={0.8}
            onPress={onCancel}
            disabled={isCropping}
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Use this photo"
            style={[styles.confirmButton, isCropping && styles.confirmButtonBusy]}
            activeOpacity={0.85}
            onPress={handleConfirm}
            disabled={isCropping}
          >
            {isCropping ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.confirmButtonText}>Use Photo</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    marginBottom: 20,
    textAlign: 'center',
  },
  cropArea: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropWindow: {
    overflow: 'hidden',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    backgroundColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 28,
    alignSelf: 'stretch',
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  confirmButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonBusy: {
    opacity: 0.7,
  },
  confirmButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
