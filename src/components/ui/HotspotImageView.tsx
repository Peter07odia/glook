/**
 * HotspotImageView
 *
 * Renders an outfit image with absolutely-positioned hotspot dots layered
 * over the detected garments. Dots fade in once detection lands; they do
 * NOT block the image from showing.
 *
 * Hotspot bboxes are normalized (0..1) by the detector, so the dot
 * positions scale with whatever layout box the parent gives the image.
 * Markers start at item centers and spread within their boxes when close together.
 *
 * Tap a dot -> onHotspotPress(hotspot). Tap the image body (anywhere not
 * inside a dot's hit area) -> onImagePress, if provided. The parent
 * decides what to do with each; the inspection view uses selection to
 * show the detected item's details and actions inline.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AccessibilityInfo,
  Image,
  LayoutChangeEvent,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import type { Hotspot } from '../../services/hotspotService';
import { buildFocusMaskRects, hotspotAtPoint, layoutHotspotDots } from './hotspotFocusGeometry';

interface HotspotImageViewProps {
  imageUrl?: string;
  hotspots?: Hotspot[];
  selectedHotspot?: Hotspot | null;
  onHotspotPress?: (hotspot: Hotspot) => void;
  onImagePress?: () => void;
  selectOnImageTap?: boolean;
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

const DOT_SIZE = 16;
const DOT_TOUCH_SIZE = 44;
const DOT_HALO_SIZE = 34;

export default function HotspotImageView({
  imageUrl,
  hotspots = [],
  selectedHotspot = null,
  onHotspotPress,
  onImagePress,
  selectOnImageTap = false,
  style,
  aspectRatio = 0.75,
  onNaturalSizeResolved,
  hideImage = false,
}: HotspotImageViewProps) {
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number } | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const dotsOpacity = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);

  // Dots fade in once the image rect is computable AND we have hotspots.
  // When hideImage is true (overlay mode), imageReady doesn't reflect a
  // real onLoad — natural size resolution alone is sufficient.
  const readyForDots = hideImage ? !!naturalSize : loadedUri === imageUrl;
  useEffect(() => {
    if (readyForDots && hotspots.length > 0) {
      Animated.timing(dotsOpacity, {
        toValue: 1,
        duration: reduceMotion ? 0 : 350,
        useNativeDriver: true,
      }).start();
    } else {
      dotsOpacity.setValue(0);
    }
    return () => dotsOpacity.stopAnimation();
  }, [readyForDots, hotspots.length, dotsOpacity, reduceMotion]);

  // Resolve the source image's natural dimensions so we know how
  // `resizeMode="contain"` maps it inside the container.
  useEffect(() => {
    if (!imageUrl) return;
    setNaturalSize(null);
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
  const dotPositions = useMemo(() => imageRect ? layoutHotspotDots(hotspots, imageRect) : [], [hotspots, imageRect]);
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
          onPress={event => {
            if (selectOnImageTap && imageRect) {
              const x = (event.nativeEvent.locationX - imageRect.x) / imageRect.w;
              const y = (event.nativeEvent.locationY - imageRect.y) / imageRect.h;
              const hotspot = hotspotAtPoint(hotspots, x, y);
              if (hotspot) { onHotspotPress?.(hotspot); return; }
            }
            onImagePress?.();
          }}
          style={StyleSheet.absoluteFill}
        >
          {imageUrl ? (
            <Image
              key={imageUrl}
              source={{ uri: imageUrl }}
              style={styles.image}
              resizeMode="contain"
              onLoad={() => setLoadedUri(imageUrl)}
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
            // Use the contained image rect and keep nearby markers apart.
            const centerX = dotPositions[idx].x;
            const centerY = dotPositions[idx].y;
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
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`Select ${label}`}
      accessibilityState={{ selected }}
      style={[
        styles.dotWrap,
        muted && styles.dotWrapMuted,
        {
          left: leftPx - DOT_TOUCH_SIZE / 2,
          top: topPx - DOT_TOUCH_SIZE / 2,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.dotHalo,
          selected && styles.dotHaloSelected,
          { opacity: selected ? .34 : .16 },
        ]}
      />
      <Animated.View
        style={[
          styles.dot,
          selected && styles.dotSelected,
        ]}
      />
    </TouchableOpacity>
  );
}

function SelectionFrame({
  x,
  y,
  w,
  h,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  return (
    <View
      pointerEvents="none"
      style={[styles.selectionFrame, { left: x, top: y, width: w, height: h }]}
    />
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
    backgroundColor: 'rgba(17,24,39,0.22)',
  },
  selectionFrame: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.96)',
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  dotWrap: {
    position: 'absolute',
    width: DOT_TOUCH_SIZE,
    height: DOT_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotWrapMuted: {
    opacity: 0.32,
  },
  dotHalo: {
    position: 'absolute',
    width: DOT_HALO_SIZE,
    height: DOT_HALO_SIZE,
    borderRadius: DOT_HALO_SIZE / 2,
    backgroundColor: 'rgba(17,24,39,0.26)',
  },
  dotHaloSelected: {
    backgroundColor: 'rgba(255,255,255,0.62)',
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
