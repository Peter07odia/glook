/**
 * HotspotImageView
 *
 * Renders an outfit image with absolutely-positioned hotspot dots layered
 * over the detected garments. Dots fade in once detection lands; they do
 * NOT block the image from showing.
 *
 * Hotspot bboxes are normalized (0..1) by the detector, so the dot
 * positions scale with whatever layout box the parent gives the image.
 * Dot center = (bbox.x + bbox.w/2, bbox.y + bbox.h/2).
 *
 * Tap a dot -> onHotspotPress(hotspot). Tap the image body (anywhere not
 * inside a dot's hit area) -> onImagePress, if provided. The parent
 * decides what to do with each; the inspection view uses selection to
 * show the detected item's details and actions inline.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  LayoutChangeEvent,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import type { Hotspot } from '../../services/hotspotService';
import { buildFocusMaskRects } from './hotspotFocusGeometry';

interface HotspotImageViewProps {
  imageUrl?: string;
  hotspots?: Hotspot[];
  selectedHotspot?: Hotspot | null;
  onHotspotPress?: (hotspot: Hotspot) => void;
  onImagePress?: () => void;
  /** Optional style overrides for the outer wrapper (e.g. card sizing). */
  style?: ViewStyle;
  /** Optional aspect ratio override; defaults to 0.75 (4:3 portrait-ish). */
  aspectRatio?: number;
  /** Reports resolved source dimensions when a parent needs natural card height. */
  onNaturalSizeResolved?: (width: number, height: number) => void;
  /**
   * When true, suppresses rendering of the underlying Image but still
   * fetches its natural dimensions for hotspot positioning. Use when the
   * component is layered over a separately-rendered image (e.g., over
   * ZoomableImage in ProductPreviewModal) to avoid double-painting.
   */
  hideImage?: boolean;
}

const DOT_SIZE = 22;

export default function HotspotImageView({
  imageUrl,
  hotspots = [],
  selectedHotspot = null,
  onHotspotPress,
  onImagePress,
  style,
  aspectRatio = 0.75,
  onNaturalSizeResolved,
  hideImage = false,
}: HotspotImageViewProps) {
  const [imageReady, setImageReady] = useState(false);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number } | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const dotsOpacity = useRef(new Animated.Value(0)).current;

  // Dots fade in once the image rect is computable AND we have hotspots.
  // When hideImage is true (overlay mode), imageReady doesn't reflect a
  // real onLoad — natural size resolution alone is sufficient.
  const readyForDots = hideImage ? !!naturalSize : imageReady;
  useEffect(() => {
    if (readyForDots && hotspots.length > 0) {
      Animated.timing(dotsOpacity, {
        toValue: 1,
        duration: 350,
        useNativeDriver: true,
      }).start();
    } else {
      dotsOpacity.setValue(0);
    }
  }, [readyForDots, hotspots.length, dotsOpacity]);

  // Resolve the source image's natural dimensions so we know how
  // `resizeMode="contain"` maps it inside the container.
  useEffect(() => {
    if (!imageUrl) return;
    let cancelled = false;
    Image.getSize(
      imageUrl,
      (w, h) => {
        if (!cancelled) {
          setNaturalSize({ w, h });
          onNaturalSizeResolved?.(w, h);
        }
      },
      () => {
        if (!cancelled) setNaturalSize(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [imageUrl, onNaturalSizeResolved]);

  const handleContainerLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setContainerSize({ w: width, h: height });
  };

  /**
   * Compute the actual rendered image rect inside the container under
   * `resizeMode="contain"`. The image is scaled uniformly to fit, then
   * centered — so there's either horizontal or vertical letterboxing.
   * Dots get positioned in this rect, not in the container's full area.
   */
  const imageRect = useMemo(() => {
    if (!containerSize || !naturalSize) return null;
    const cAspect = containerSize.w / containerSize.h;
    const iAspect = naturalSize.w / naturalSize.h;
    let w: number;
    let h: number;
    if (iAspect > cAspect) {
      // Image is wider than container → fits to width, letterbox top/bottom
      w = containerSize.w;
      h = containerSize.w / iAspect;
    } else {
      // Image is taller than container → fits to height, letterbox left/right
      h = containerSize.h;
      w = containerSize.h * iAspect;
    }
    return {
      x: (containerSize.w - w) / 2,
      y: (containerSize.h - h) / 2,
      w,
      h,
    };
  }, [containerSize, naturalSize]);

  const selectedRect = useMemo(() => {
    if (!imageRect || !selectedHotspot) return null;
    return {
      x: imageRect.x + selectedHotspot.bbox.x * imageRect.w,
      y: imageRect.y + selectedHotspot.bbox.y * imageRect.h,
      w: selectedHotspot.bbox.w * imageRect.w,
      h: selectedHotspot.bbox.h * imageRect.h,
    };
  }, [imageRect, selectedHotspot]);
  const focusMaskRects = useMemo(() => {
    if (!imageRect || !selectedRect) return [];
    return buildFocusMaskRects(imageRect, selectedRect);
  }, [imageRect, selectedRect]);

  return (
    <View
      style={[styles.container, { aspectRatio }, style]}
      onLayout={handleContainerLayout}
    >
      {!hideImage && (
        <TouchableOpacity
          activeOpacity={0.95}
          onPress={onImagePress}
          style={StyleSheet.absoluteFill}
        >
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.image}
              resizeMode="contain"
              onLoad={() => setImageReady(true)}
            />
          ) : (
            <View style={[styles.image, styles.placeholder]} />
          )}
        </TouchableOpacity>
      )}

      <Animated.View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { opacity: dotsOpacity }]}
      >
        {focusMaskRects.map((rect, index) => (
          <View
            key={`focus-mask-${index}`}
            pointerEvents="none"
            style={[
              styles.inspectionWash,
              { left: rect.x, top: rect.y, width: rect.w, height: rect.h },
            ]}
          />
        ))}
        {selectedRect && <SelectionFrame {...selectedRect} />}
        {imageRect &&
          hotspots.map((h, idx) => {
            // Bbox is normalized 0..1 against the source image. Translate
            // to the actual on-screen pixel position of the rendered image
            // inside the container (accounting for contain letterboxing).
            const centerX = imageRect.x + (h.bbox.x + h.bbox.w / 2) * imageRect.w;
            const centerY = imageRect.y + (h.bbox.y + h.bbox.h / 2) * imageRect.h;
            return (
              <Dot
                key={`${h.label}-${idx}`}
                leftPx={centerX}
                topPx={centerY}
                label={h.label}
                selected={h === selectedHotspot}
                muted={Boolean(selectedHotspot) && h !== selectedHotspot}
                onPress={() => onHotspotPress?.(h)}
              />
            );
          })}
      </Animated.View>
    </View>
  );
}

interface DotProps {
  leftPx: number;
  topPx: number;
  label: string;
  selected: boolean;
  muted: boolean;
  onPress: () => void;
}

function Dot({ leftPx, topPx, label, selected, muted, onPress }: DotProps) {
  // Subtle pulse so dots are noticed without screaming for attention.
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  const haloOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`Select ${label}`}
      style={[
        styles.dotWrap,
        muted && styles.dotWrapMuted,
        {
          left: leftPx - DOT_SIZE,
          top: topPx - DOT_SIZE,
        },
      ]}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
    >
      <Animated.View
        style={[
          styles.dotHalo,
          selected && styles.dotHaloSelected,
          { opacity: haloOpacity },
        ]}
      />
      <Animated.View
        style={[
          styles.dot,
          selected && styles.dotSelected,
          { transform: [{ scale }] },
        ]}
      />
    </TouchableOpacity>
  );
}

function SelectionFrame({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <View pointerEvents="none" style={[styles.selectionFrame, { left: x, top: y, width: w, height: h }]}>
      <View style={[styles.corner, styles.cornerTopLeft]} />
      <View style={[styles.corner, styles.cornerTopRight]} />
      <View style={[styles.corner, styles.cornerBottomLeft]} />
      <View style={[styles.corner, styles.cornerBottomRight]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 20,
    // Light neutral so letterbox bars under resizeMode="contain" read as
    // breathing room rather than dark crops. Matches the page background tone.
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  inspectionWash: {
    position: 'absolute',
    backgroundColor: 'rgba(17,24,39,0.56)',
  },
  selectionFrame: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  corner: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.94,
    shadowRadius: 5,
  },
  cornerTopLeft: {
    top: 0,
    left: 0,
    borderLeftWidth: 3,
    borderTopWidth: 3,
    borderTopLeftRadius: 5,
  },
  cornerTopRight: {
    top: 0,
    right: 0,
    borderRightWidth: 3,
    borderTopWidth: 3,
    borderTopRightRadius: 5,
  },
  cornerBottomLeft: {
    bottom: 0,
    left: 0,
    borderLeftWidth: 3,
    borderBottomWidth: 3,
    borderBottomLeftRadius: 5,
  },
  cornerBottomRight: {
    bottom: 0,
    right: 0,
    borderRightWidth: 3,
    borderBottomWidth: 3,
    borderBottomRightRadius: 5,
  },
  dotWrap: {
    position: 'absolute',
    width: DOT_SIZE * 2,
    height: DOT_SIZE * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotWrapMuted: {
    opacity: 0.32,
  },
  dotHalo: {
    position: 'absolute',
    width: DOT_SIZE * 2,
    height: DOT_SIZE * 2,
    borderRadius: DOT_SIZE,
    backgroundColor: 'rgba(17,24,39,0.34)',
  },
  dotHaloSelected: {
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  dotSelected: {
    backgroundColor: '#111827',
    borderColor: '#FFFFFF',
  },
});
