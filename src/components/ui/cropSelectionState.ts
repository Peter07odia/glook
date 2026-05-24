import type { HotspotBbox } from '../../services/hotspotModel';

export type CropResizeHandle = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

const MIN_SIZE = 0.05;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function createInitialCropSelection(seed?: HotspotBbox): HotspotBbox {
  return seed ? { ...seed } : { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
}

export function moveCropSelection(
  bbox: HotspotBbox,
  deltaX: number,
  deltaY: number,
): HotspotBbox {
  return {
    ...bbox,
    x: clamp(bbox.x + deltaX, 0, 1 - bbox.w),
    y: clamp(bbox.y + deltaY, 0, 1 - bbox.h),
  };
}

export function resizeCropSelection(
  bbox: HotspotBbox,
  handle: CropResizeHandle,
  deltaX: number,
  deltaY: number,
): HotspotBbox {
  const right = bbox.x + bbox.w;
  const bottom = bbox.y + bbox.h;
  let left = bbox.x;
  let top = bbox.y;
  let nextRight = right;
  let nextBottom = bottom;

  if (handle.includes('Left')) {
    left = clamp(bbox.x + deltaX, 0, right - MIN_SIZE);
  } else {
    nextRight = clamp(right + deltaX, bbox.x + MIN_SIZE, 1);
  }
  if (handle.includes('top') || handle.includes('Top')) {
    top = clamp(bbox.y + deltaY, 0, bottom - MIN_SIZE);
  } else {
    nextBottom = clamp(bottom + deltaY, bbox.y + MIN_SIZE, 1);
  }

  return {
    x: left,
    y: top,
    w: Math.max(MIN_SIZE, nextRight - left),
    h: Math.max(MIN_SIZE, nextBottom - top),
  };
}
