import type { HotspotBbox } from './hotspotModel';

type ImageDimensions = { width: number; height: number };
type PixelCrop = { originX: number; originY: number; width: number; height: number };

export function normalizedBboxToCrop(
  bbox: HotspotBbox,
  source: ImageDimensions,
  paddingRatio = 0.06,
): PixelCrop {
  const boxX = bbox.x * source.width;
  const boxY = bbox.y * source.height;
  const boxWidth = bbox.w * source.width;
  const boxHeight = bbox.h * source.height;
  const padX = boxWidth * paddingRatio;
  const padY = boxHeight * paddingRatio;
  const left = Math.max(0, Math.floor(boxX - padX));
  const top = Math.max(0, Math.floor(boxY - padY));
  const right = Math.min(source.width, Math.ceil(boxX + boxWidth + padX));
  const bottom = Math.min(source.height, Math.ceil(boxY + boxHeight + padY));

  return {
    originX: left,
    originY: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}
