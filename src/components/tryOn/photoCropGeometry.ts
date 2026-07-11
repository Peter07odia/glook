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

export function getCoverScale(image: Size, window: Size): number {
  'worklet';
  return Math.max(window.width / image.width, window.height / image.height);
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
  const { x, y } = clampTranslation(transform, image, window);
  const total = getCoverScale(image, window) * transform.scale;

  // Displayed image top-left relative to the window's top-left.
  const offsetX = (window.width - image.width * total) / 2 + x;
  const offsetY = (window.height - image.height * total) / 2 + y;

  // The window itself, mapped back into original image pixels.
  const originX = Math.max(0, Math.round(-offsetX / total));
  const originY = Math.max(0, Math.round(-offsetY / total));
  const width = Math.min(
    Math.round(window.width / total),
    image.width - originX
  );
  const height = Math.min(
    Math.round(window.height / total),
    image.height - originY
  );

  return { originX, originY, width, height };
}
