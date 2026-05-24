import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import type { HotspotBbox } from '../../services/hotspotModel';
import {
  createInitialCropSelection,
  moveCropSelection,
  resizeCropSelection,
  type CropResizeHandle,
} from './cropSelectionState';
import { AppText } from './Typography';
import { colors } from '../../constants/colors';

interface AdjustableCropOverlayProps {
  imageUrl: string;
  initialBbox?: HotspotBbox;
  onCancel: () => void;
  onConfirm: (bbox: HotspotBbox) => void;
}

type ImageRect = { x: number; y: number; w: number; h: number };

export default function AdjustableCropOverlay({
  imageUrl,
  initialBbox,
  onCancel,
  onConfirm,
}: AdjustableCropOverlayProps) {
  const [bbox, setBbox] = useState(() => createInitialCropSelection(initialBbox));
  const [container, setContainer] = useState<{ w: number; h: number } | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const startBbox = useRef(bbox);

  useEffect(() => {
    setBbox(createInitialCropSelection(initialBbox));
  }, [initialBbox]);

  useEffect(() => {
    Image.getSize(imageUrl, (w, h) => setNatural({ w, h }), () => setNatural(null));
  }, [imageUrl]);

  const imageRect: ImageRect | null = (() => {
    if (!container || !natural) return null;
    const imageRatio = natural.w / natural.h;
    const containerRatio = container.w / container.h;
    if (imageRatio > containerRatio) {
      const h = container.w / imageRatio;
      return { x: 0, y: (container.h - h) / 2, w: container.w, h };
    }
    const w = container.h * imageRatio;
    return { x: (container.w - w) / 2, y: 0, w, h: container.h };
  })();

  const beginGesture = () => {
    startBbox.current = bbox;
  };
  const applyGesture = (
    mode: 'move' | CropResizeHandle,
    dx: number,
    dy: number,
  ) => {
    if (!imageRect) return;
    const deltaX = dx / imageRect.w;
    const deltaY = dy / imageRect.h;
    setBbox(
      mode === 'move'
        ? moveCropSelection(startBbox.current, deltaX, deltaY)
        : resizeCropSelection(startBbox.current, mode, deltaX, deltaY),
    );
  };
  const responder = (mode: 'move' | CropResizeHandle) => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: beginGesture,
    onPanResponderMove: (_event, gesture) => applyGesture(mode, gesture.dx, gesture.dy),
  }).panHandlers;

  const selectionRect = imageRect
    ? {
        left: imageRect.x + bbox.x * imageRect.w,
        top: imageRect.y + bbox.y * imageRect.h,
        width: bbox.w * imageRect.w,
        height: bbox.h * imageRect.h,
      }
    : null;
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setContainer({ w: width, h: height });
  };

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
      <View style={styles.wash} />
      {selectionRect ? (
        <View style={[styles.selection, selectionRect]} {...responder('move')}>
          <View style={[styles.handle, styles.topLeft]} {...responder('topLeft')} />
          <View style={[styles.handle, styles.topRight]} {...responder('topRight')} />
          <View style={[styles.handle, styles.bottomLeft]} {...responder('bottomLeft')} />
          <View style={[styles.handle, styles.bottomRight]} {...responder('bottomRight')} />
        </View>
      ) : null}
      <View style={styles.controls}>
        <TouchableOpacity style={styles.cancel} onPress={onCancel}>
          <AppText style={styles.cancelText}>Cancel</AppText>
        </TouchableOpacity>
        <TouchableOpacity style={styles.confirm} onPress={() => onConfirm(bbox)}>
          <AppText style={styles.confirmText}>Use Selection</AppText>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const HANDLE_SIZE = 22;

const styles = StyleSheet.create({
  wash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  selection: {
    position: 'absolute',
    borderColor: '#FFFFFF',
    borderWidth: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  handle: {
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderColor: colors.primary,
    borderWidth: 2,
    borderRadius: HANDLE_SIZE / 2,
  },
  topLeft: { left: -HANDLE_SIZE / 2, top: -HANDLE_SIZE / 2 },
  topRight: { right: -HANDLE_SIZE / 2, top: -HANDLE_SIZE / 2 },
  bottomLeft: { left: -HANDLE_SIZE / 2, bottom: -HANDLE_SIZE / 2 },
  bottomRight: { right: -HANDLE_SIZE / 2, bottom: -HANDLE_SIZE / 2 },
  controls: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 20,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  cancel: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 18,
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelText: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  confirm: {
    backgroundColor: colors.primary,
    borderRadius: 22,
    paddingHorizontal: 20,
    minHeight: 44,
    justifyContent: 'center',
  },
  confirmText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
