// Turns the vision model's "this is a screenshot, the product photo is here"
// answer into a safe pixel crop. Returns null whenever cropping could make the
// photo worse, so the upload simply keeps the original image.

export interface ScreenshotCropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

interface ScreenshotAnalysis {
  isScreenshot?: boolean;
  // Gemini's native box format: [ymin, xmin, ymax, xmax] on a 0-1000 scale.
  productPhotoBox?: unknown;
}

const BOX_SCALE = 1000;
// A box covering almost the whole image means there is nothing to remove.
const MAX_AREA_FRACTION = 0.92;
// A tiny box is more likely a thumbnail or colour swatch than the product photo.
const MIN_AREA_FRACTION = 0.08;
const MIN_SIDE_PX = 240;
const EDGE_INSET_FRACTION = 0.01;

export function getScreenshotCropRect(
  analysis: ScreenshotAnalysis | null | undefined,
  imageWidth: number | undefined,
  imageHeight: number | undefined,
): ScreenshotCropRect | null {
  if (!analysis?.isScreenshot) return null;
  if (!imageWidth || !imageHeight || imageWidth <= 0 || imageHeight <= 0) return null;

  const box = analysis.productPhotoBox;
  if (!Array.isArray(box) || box.length !== 4) return null;
  const values = box.map(Number);
  if (values.some(value => !Number.isFinite(value) || value < 0 || value > BOX_SCALE)) return null;

  const [yMin, xMin, yMax, xMax] = values;
  if (yMax <= yMin || xMax <= xMin) return null;

  const areaFraction = ((yMax - yMin) / BOX_SCALE) * ((xMax - xMin) / BOX_SCALE);
  if (areaFraction < MIN_AREA_FRACTION || areaFraction > MAX_AREA_FRACTION) return null;

  // Trim a hair inside the box so a sliver of page background or a border
  // line at the photo's edge does not survive the crop.
  const insetX = ((xMax - xMin) / BOX_SCALE) * imageWidth * EDGE_INSET_FRACTION;
  const insetY = ((yMax - yMin) / BOX_SCALE) * imageHeight * EDGE_INSET_FRACTION;
  const originX = Math.round((xMin / BOX_SCALE) * imageWidth + insetX);
  const originY = Math.round((yMin / BOX_SCALE) * imageHeight + insetY);
  const width = Math.min(
    imageWidth - originX,
    Math.round(((xMax - xMin) / BOX_SCALE) * imageWidth - insetX * 2),
  );
  const height = Math.min(
    imageHeight - originY,
    Math.round(((yMax - yMin) / BOX_SCALE) * imageHeight - insetY * 2),
  );
  if (width < MIN_SIDE_PX || height < MIN_SIDE_PX) return null;

  return { originX, originY, width, height };
}

const MAX_NAME_LENGTH = 80;

// The product title printed on the store page, when the model could read one.
export function getScreenshotProductName(analysis: {
  isScreenshot?: boolean;
  visibleProductName?: unknown;
} | null | undefined): string | null {
  if (!analysis?.isScreenshot || typeof analysis.visibleProductName !== 'string') return null;
  // Models occasionally spill other JSON fields into this string
  // ("Gown Detail_closeup: false Colors: {…}"); keep only the title before it.
  const name = analysis.visibleProductName
    .split(/\s+[A-Za-z_]+:\s/)[0]
    .replace(/\s+/g, ' ')
    .trim();
  if (name.length < 3 || /[{}[\]]/.test(name)) return null;
  return name.length > MAX_NAME_LENGTH ? name.slice(0, MAX_NAME_LENGTH).trim() : name;
}
