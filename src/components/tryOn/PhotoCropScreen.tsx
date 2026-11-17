import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Dimensions,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { colors } from '../../constants/colors';
import type { HotspotBbox } from '../../services/hotspotModel';
import {
  clampTranslation,
  computeSelectionCropRect,
  fitImageWithin,
  type Size,
} from './photoCropGeometry';

const MAX_SCALE = 4;
const MIN_CROP_SIZE = 64;
const HANDLE_TOUCH_SIZE = 44;

const screen = Dimensions.get('window');
const MAX_STAGE: Size = {
  width: Math.max(240, screen.width - 32),
  height: Math.max(280, screen.height - 300),
};
const DEFAULT_STAGE: Size = {
  width: Math.min(MAX_STAGE.width, (MAX_STAGE.height * 3) / 4),
  height: Math.min(MAX_STAGE.height, (MAX_STAGE.width * 4) / 3),
};

type ResizeHandle =
  | 'topLeft'
  | 'top'
  | 'topRight'
  | 'right'
  | 'bottomRight'
  | 'bottom'
  | 'bottomLeft'
  | 'left';

const RESIZE_HANDLES: ResizeHandle[] = [
  'topLeft',
  'top',
  'topRight',
  'right',
  'bottomRight',
  'bottom',
  'bottomLeft',
  'left',
];

interface CropValues {
  x: SharedValue<number>;
  y: SharedValue<number>;
  width: SharedValue<number>;
  height: SharedValue<number>;
}

interface PhotoCropScreenProps {
  visible: boolean;
  imageUri: string | null;
  onCancel: () => void;
  onConfirm: (croppedUri: string, selection?: HotspotBbox) => void;
  initialSelection?: HotspotBbox;
  title?: string;
  confirmLabel?: string;
  requireCrop?: boolean;
}

interface CropHandleProps {
  handle: ResizeHandle;
  crop: CropValues;
  stage: Size;
}

function clamp(value: number, minimum: number, maximum: number) {
  'worklet';
  return Math.min(maximum, Math.max(minimum, value));
}

function CropHandle({ handle, crop, stage }: CropHandleProps) {
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startWidth = useSharedValue(0);
  const startHeight = useSharedValue(0);

  const movesLeft = handle === 'left' || handle === 'topLeft' || handle === 'bottomLeft';
  const movesRight = handle === 'right' || handle === 'topRight' || handle === 'bottomRight';
  const movesTop = handle === 'top' || handle === 'topLeft' || handle === 'topRight';
  const movesBottom = handle === 'bottom' || handle === 'bottomLeft' || handle === 'bottomRight';
  const horizontalCenter = handle === 'top' || handle === 'bottom';
  const verticalCenter = handle === 'left' || handle === 'right';

  const gesture = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      startX.value = crop.x.value;
      startY.value = crop.y.value;
      startWidth.value = crop.width.value;
      startHeight.value = crop.height.value;
    })
    .onUpdate((event) => {
      const originalRight = startX.value + startWidth.value;
      const originalBottom = startY.value + startHeight.value;
      const minWidth = Math.min(MIN_CROP_SIZE, startWidth.value);
      const minHeight = Math.min(MIN_CROP_SIZE, startHeight.value);
      let left = startX.value;
      let top = startY.value;
      let right = originalRight;
      let bottom = originalBottom;

      if (movesLeft) {
        left = clamp(startX.value + event.translationX, 0, originalRight - minWidth);
      }
      if (movesRight) {
        right = clamp(originalRight + event.translationX, startX.value + minWidth, stage.width);
      }
      if (movesTop) {
        top = clamp(startY.value + event.translationY, 0, originalBottom - minHeight);
      }
      if (movesBottom) {
        bottom = clamp(originalBottom + event.translationY, startY.value + minHeight, stage.height);
      }

      crop.x.value = left;
      crop.y.value = top;
      crop.width.value = right - left;
      crop.height.value = bottom - top;
    });

  const positionStyle = useAnimatedStyle(() => {
    const centerX = horizontalCenter
      ? crop.x.value + crop.width.value / 2
      : movesLeft
        ? crop.x.value
        : crop.x.value + crop.width.value;
    const centerY = verticalCenter
      ? crop.y.value + crop.height.value / 2
      : movesTop
        ? crop.y.value
        : crop.y.value + crop.height.value;

    return {
      left: centerX - HANDLE_TOUCH_SIZE / 2,
      top: centerY - HANDLE_TOUCH_SIZE / 2,
    };
  });

  const isCorner = !horizontalCenter && !verticalCenter;
  const visualStyle = isCorner
    ? styles.cornerHandle
    : horizontalCenter
      ? styles.horizontalEdgeHandle
      : styles.verticalEdgeHandle;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[styles.handleTouchTarget, positionStyle]}
        accessibilityRole="adjustable"
        accessibilityLabel={`${handle} crop handle`}
      >
        <View style={visualStyle} />
      </Animated.View>
    </GestureDetector>
  );
}

function CropShade({ crop, stage }: { crop: CropValues; stage: Size }) {
  const topStyle = useAnimatedStyle(() => ({
    width: stage.width,
    height: Math.max(0, crop.y.value),
  }));
  const bottomStyle = useAnimatedStyle(() => ({
    top: crop.y.value + crop.height.value,
    width: stage.width,
    height: Math.max(0, stage.height - crop.y.value - crop.height.value),
  }));
  const leftStyle = useAnimatedStyle(() => ({
    top: crop.y.value,
    width: Math.max(0, crop.x.value),
    height: crop.height.value,
  }));
  const rightStyle = useAnimatedStyle(() => ({
    left: crop.x.value + crop.width.value,
    top: crop.y.value,
    width: Math.max(0, stage.width - crop.x.value - crop.width.value),
    height: crop.height.value,
  }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.cropShade, styles.shadeTop, topStyle]} />
      <Animated.View style={[styles.cropShade, bottomStyle]} />
      <Animated.View style={[styles.cropShade, leftStyle]} />
      <Animated.View style={[styles.cropShade, rightStyle]} />
    </View>
  );
}

/** Free-form avatar crop with independent edges plus photo pan and pinch. */
export function PhotoCropScreen({ visible, imageUri, onCancel, onConfirm, initialSelection,
  title = 'Crop Your Photo', confirmLabel = 'Use Photo', requireCrop = false }: PhotoCropScreenProps) {
  const [imageSize, setImageSize] = useState<Size | null>(null);
  const [isCropping, setIsCropping] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);
  const cropX = useSharedValue(0);
  const cropY = useSharedValue(0);
  const cropWidth = useSharedValue(DEFAULT_STAGE.width);
  const cropHeight = useSharedValue(DEFAULT_STAGE.height);

  const stageSize = imageSize ? fitImageWithin(imageSize, MAX_STAGE) : DEFAULT_STAGE;
  const crop: CropValues = { x: cropX, y: cropY, width: cropWidth, height: cropHeight };

  useEffect(() => {
    setImageSize(null);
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
          setImageSize(null);
        }
      },
    );
    return () => {
      stale = true;
    };
  }, [imageUri]);

  useEffect(() => {
    scale.value = 1;
    savedScale.value = 1;
    translateX.value = 0;
    translateY.value = 0;
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;

    cropX.value = (initialSelection?.x ?? 0) * stageSize.width;
    cropY.value = (initialSelection?.y ?? 0) * stageSize.height;
    cropWidth.value = (initialSelection?.w ?? 1) * stageSize.width;
    cropHeight.value = (initialSelection?.h ?? 1) * stageSize.height;
    // Shared values are stable refs; stage dimensions drive the reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUri, stageSize.height, stageSize.width, initialSelection]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isCropping) {
        onCancel();
      }
      return true;
    });

    return () => subscription.remove();
  }, [isCropping, onCancel, visible]);

  const clampCurrent = (tx: number, ty: number, nextScale: number) => {
    'worklet';
    if (!imageSize) {
      return { x: 0, y: 0 };
    }
    return clampTranslation(
      { scale: nextScale, translateX: tx, translateY: ty },
      imageSize,
      stageSize,
    );
  };

  const pinch = Gesture.Pinch()
    .onUpdate((event) => {
      const nextScale = Math.min(Math.max(savedScale.value * event.scale, 1), MAX_SCALE);
      const nextTranslation = clampCurrent(translateX.value, translateY.value, nextScale);
      scale.value = nextScale;
      translateX.value = nextTranslation.x;
      translateY.value = nextTranslation.y;
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const pan = Gesture.Pan()
    .maxPointers(2)
    .onUpdate((event) => {
      const nextTranslation = clampCurrent(
        savedTranslateX.value + event.translationX,
        savedTranslateY.value + event.translationY,
        scale.value,
      );
      translateX.value = nextTranslation.x;
      translateY.value = nextTranslation.y;
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const imageGesture = Gesture.Simultaneous(pinch, pan);
  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ] as const,
  }));
  const frameStyle = useAnimatedStyle(() => ({
    left: cropX.value,
    top: cropY.value,
    width: cropWidth.value,
    height: cropHeight.value,
  }));

  const handleConfirm = async () => {
    if (!imageUri || isCropping) {
      return;
    }
    if (!imageSize) {
      if (requireCrop) { Alert.alert('Photo unavailable', 'Please reopen the photo and try again.'); return; }
      onConfirm(imageUri);
      return;
    }

    setIsCropping(true);
    try {
      const rect = computeSelectionCropRect(
        {
          scale: scale.value,
          translateX: translateX.value,
          translateY: translateY.value,
        },
        {
          x: cropX.value,
          y: cropY.value,
          width: cropWidth.value,
          height: cropHeight.value,
        },
        imageSize,
        stageSize,
      );
      const result = await manipulateAsync(imageUri, [{ crop: rect }], {
        compress: 0.9,
        format: SaveFormat.JPEG,
      });
      if (requireCrop) onConfirm(result.uri, { x: rect.originX / imageSize.width, y: rect.originY / imageSize.height,
        w: rect.width / imageSize.width, h: rect.height / imageSize.height });
      else onConfirm(result.uri);
    } catch (error) {
      if (requireCrop) Alert.alert('Couldn’t select that area', 'Please adjust the selection and try again.');
      else { console.warn('Photo crop failed, using original image:', error); onConfirm(imageUri); }
    } finally {
      setIsCropping(false);
    }
  };

  if (!visible) {
    return null;
  }

  return (
    <GestureHandlerRootView
      testID="photo-crop-modal"
      style={styles.container}
      accessibilityViewIsModal
      importantForAccessibility="yes"
    >
      <View style={styles.headingRow}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.freeCropBadge}>
          <Text style={styles.freeCropBadgeText}>FREE CROP</Text>
        </View>
      </View>
      <Text style={styles.subtitle}>Drag the photo, pinch to zoom, or pull any edge and corner</Text>

      <View
        testID="photo-crop-stage"
        style={[styles.cropStage, { width: stageSize.width, height: stageSize.height }]}
      >
        <View style={styles.imageClip}>
          <GestureDetector gesture={imageGesture}>
            <Animated.View style={[styles.imageLayer, imageStyle]}>
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
              ) : null}
            </Animated.View>
          </GestureDetector>
        </View>

        <CropShade crop={crop} stage={stageSize} />
        <Animated.View pointerEvents="none" style={[styles.cropFrame, frameStyle]}>
          <View style={[styles.gridLine, styles.gridVerticalOne]} />
          <View style={[styles.gridLine, styles.gridVerticalTwo]} />
          <View style={[styles.gridLine, styles.gridHorizontalOne]} />
          <View style={[styles.gridLine, styles.gridHorizontalTwo]} />
        </Animated.View>
        {RESIZE_HANDLES.map((handle) => (
          <CropHandle key={handle} handle={handle} crop={crop} stage={stageSize} />
        ))}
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
          accessibilityLabel={requireCrop ? confirmLabel : 'Use this photo'}
          style={[styles.confirmButton, isCropping && styles.confirmButtonBusy]}
          activeOpacity={0.85}
          onPress={handleConfirm}
          disabled={isCropping}
        >
          {isCropping ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.confirmButtonText}>{confirmLabel}</Text>
          )}
        </TouchableOpacity>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#050505',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    zIndex: 1000,
    elevation: 1000,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: -0.3,
  },
  freeCropBadge: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  freeCropBadgeText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  subtitle: {
    maxWidth: 360,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.68)',
    marginBottom: 18,
    textAlign: 'center',
  },
  cropStage: {
    borderRadius: 3,
    backgroundColor: '#161616',
  },
  imageClip: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    borderRadius: 3,
  },
  imageLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  cropShade: {
    position: 'absolute',
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  shadeTop: {
    top: 0,
  },
  cropFrame: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#fff',
  },
  gridLine: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  gridVerticalOne: {
    left: '33.333%',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
  },
  gridVerticalTwo: {
    left: '66.666%',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
  },
  gridHorizontalOne: {
    top: '33.333%',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  gridHorizontalTwo: {
    top: '66.666%',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  handleTouchTarget: {
    position: 'absolute',
    width: HANDLE_TOUCH_SIZE,
    height: HANDLE_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerHandle: {
    width: 17,
    height: 17,
    borderRadius: 4,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#111',
  },
  horizontalEdgeHandle: {
    width: 34,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#111',
  },
  verticalEdgeHandle: {
    width: 5,
    height: 34,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#111',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 22,
    width: '100%',
    maxWidth: 430,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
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
