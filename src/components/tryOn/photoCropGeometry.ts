// Pure geometry for the avatar photo crop step. The on-screen model: the
// image is cover-fit to the crop window, centered, then scaled about the
// window center and translated in screen pixels. These functions convert
// that view transform into a crop rect in original image pixels.

export interface Size {
  width: number;
  height: number;
}

export interface CropTransform {
  scale: number; // relative to the cover fit (1 = window exactly covered)
  translateX: number; // screen px
  translateY: number; // screen px
}

export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export interface CropSelection {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getCoverScale(image: Size, window: Size): number {
  'worklet';
  return Math.max(window.width / image.width, window.height / image.height);
}

export function fitImageWithin(image: Size, bounds: Size): Size {
  const scale = Math.min(bounds.width / image.width, bounds.height / image.height);
  return {
    width: image.width * scale,
    height: image.height * scale,
  };
}

// Max translation on each axis is half the slack between the displayed image
// and the window, so the window can never see past an image edge.
export function clampTranslation(
  transform: CropTransform,
  image: Size,
  window: Size
): { x: number; y: number } {
  'worklet';
  const total = getCoverScale(image, window) * transform.scale;
  const maxX = Math.max((image.width * total - window.width) / 2, 0);
  const maxY = Math.max((image.height * total - window.height) / 2, 0);
  return {
    // + 0 normalizes -0 so callers can compare with ===
    x: Math.min(Math.max(transform.translateX, -maxX), maxX) + 0,
    y: Math.min(Math.max(transform.translateY, -maxY), maxY) + 0,
  };
}

export function computeCropRect(
  transform: CropTransform,
  image: Size,
  window: Size
): CropRect {
  return computeSelectionCropRect(
    transform,
    { x: 0, y: 0, width: window.width, height: window.height },
    image,
    window,
  );
}

export function computeSelectionCropRect(
  transform: CropTransform,
  selection: CropSelection,
  image: Size,
  stage: Size,
): CropRect {
  const { x, y } = clampTranslation(transform, image, stage);
  const total = getCoverScale(image, stage) * transform.scale;

  // The transformed image is centered inside the stage before translation.
  const offsetX = (stage.width - image.width * total) / 2 + x;
  const offsetY = (stage.height - image.height * total) / 2 + y;

  const left = Math.max(0, Math.min(image.width - 1, Math.round((selection.x - offsetX) / total)));
  const top = Math.max(0, Math.min(image.height - 1, Math.round((selection.y - offsetY) / total)));
  const right = Math.max(
    left + 1,
    Math.min(image.width, Math.round((selection.x + selection.width - offsetX) / total)),
  );
  const bottom = Math.max(
    top + 1,
    Math.min(image.height, Math.round((selection.y + selection.height - offsetY) / total)),
  );

  return {
    originX: left,
    originY: top,
    width: right - left,
    height: bottom - top,
  };
}
