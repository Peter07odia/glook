export type SelectionMode = 'hotspot' | 'custom_crop';
export type SelectionComposition = 'single_piece' | 'detected_set' | 'custom_outfit';

export interface NormalizedBbox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FlatLaySelection {
  mode: SelectionMode;
  bbox: NormalizedBbox;
  label?: string;
  composition?: SelectionComposition;
  detectionVersion?: number;
}

export interface PixelCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_SELECTION_RATIO = 0.05;

export function validateSelection(selection: FlatLaySelection): NormalizedBbox {
  const bbox = selection?.bbox;
  if (!bbox || ![bbox.x, bbox.y, bbox.w, bbox.h].every(Number.isFinite)) {
    throw new Error('Selected region is invalid');
  }
  if (bbox.w < MIN_SELECTION_RATIO || bbox.h < MIN_SELECTION_RATIO) {
    throw new Error('Selected region is too small');
  }
  if (
    bbox.x < 0 ||
    bbox.y < 0 ||
    bbox.x + bbox.w > 1 ||
    bbox.y + bbox.h > 1
  ) {
    throw new Error('Selected region must be inside the image');
  }
  return bbox;
}

export function selectionToPixelCrop(
  bbox: NormalizedBbox,
  dimensions: { width: number; height: number },
): PixelCrop {
  return {
    x: Math.round(bbox.x * dimensions.width),
    y: Math.round(bbox.y * dimensions.height),
    width: Math.max(1, Math.round(bbox.w * dimensions.width)),
    height: Math.max(1, Math.round(bbox.h * dimensions.height)),
  };
}
