export const normalizeOptionalString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized || null;
};

export interface CanonicalVariationRow {
  id: unknown;
  variation_type: unknown;
  variation_value: unknown;
  image_url: unknown;
  metadata: unknown;
}

interface CanonicalizeVideoSourceInput {
  requestedImageUrl: unknown;
  parentImageUrl: unknown;
  canonicalBaseImageUrl?: unknown;
  variation: CanonicalVariationRow | null;
}

export interface CanonicalVideoSource {
  imageUrl: string;
  originalImageUrl: string;
  variationId: string | null;
  variationType: string | null;
  variationValue: string | null;
  variationLabel: string | null;
}

export const buildVideoSourceMetadata = (
  source: CanonicalVideoSource,
): Record<string, string | null> => ({
  video_variation_id: source.variationId,
  video_variation_type: source.variationId ? source.variationType : null,
  video_variation_value: source.variationId ? source.variationValue : null,
  video_variation_label: source.variationId ? source.variationLabel : null,
  video_original_image_url: source.originalImageUrl,
  video_variation_image_url: source.imageUrl,
});

type CanonicalizeVideoSourceResult =
  | { ok: true; source: CanonicalVideoSource }
  | { ok: false; code: string; message: string };

const canonicalVariationLabel = (
  variationType: string | null,
  variationValue: string | null,
  metadata: unknown,
): string => {
  if (variationType === 'color' && metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    const colorName = normalizeOptionalString((metadata as Record<string, unknown>).colorName);
    if (colorName) return colorName;
  }

  if (variationValue) return variationValue;
  if (variationType === 'pose') return 'Pose variation';
  if (variationType === 'scene') return 'Scene variation';
  if (variationType === 'color') return 'Color variation';
  return 'Original look';
};

export const canonicalizeVideoSource = (
  input: CanonicalizeVideoSourceInput,
): CanonicalizeVideoSourceResult => {
  const requestedImageUrl = normalizeOptionalString(input.requestedImageUrl);
  const parentImageUrl = normalizeOptionalString(input.parentImageUrl);
  const canonicalBaseImageUrl = normalizeOptionalString(input.canonicalBaseImageUrl);

  if (input.variation) {
    const variationId = normalizeOptionalString(input.variation.id);
    const variationImageUrl = normalizeOptionalString(input.variation.image_url);
    if (!variationId || !variationImageUrl) {
      return {
        ok: false,
        code: 'VARIATION_SOURCE_INVALID',
        message: 'Selected variation does not have a valid image source',
      };
    }
    if (requestedImageUrl !== variationImageUrl) {
      return {
        ok: false,
        code: 'VIDEO_SOURCE_MISMATCH',
        message: 'Requested image does not match the selected variation',
      };
    }

    const variationType = normalizeOptionalString(input.variation.variation_type);
    const variationValue = normalizeOptionalString(input.variation.variation_value);
    return {
      ok: true,
      source: {
        imageUrl: variationImageUrl,
        originalImageUrl: canonicalBaseImageUrl ?? parentImageUrl ?? variationImageUrl,
        variationId,
        variationType,
        variationValue,
        variationLabel: canonicalVariationLabel(variationType, variationValue, input.variation.metadata),
      },
    };
  }

  if (!parentImageUrl) {
    return {
      ok: false,
      code: 'TRYON_IMAGE_MISSING',
      message: 'Try-on result does not have an image source',
    };
  }
  // A pose, scene, or color change replaces the parent image, so the user's
  // original look is only recorded on the owned base variation.
  const sourceImageUrl = requestedImageUrl === parentImageUrl || requestedImageUrl === canonicalBaseImageUrl
    ? requestedImageUrl
    : null;
  if (!sourceImageUrl) {
    return {
      ok: false,
      code: 'VIDEO_SOURCE_MISMATCH',
      message: 'Requested image does not match the try-on result',
    };
  }

  return {
    ok: true,
    source: {
      imageUrl: sourceImageUrl,
      originalImageUrl: sourceImageUrl,
      variationId: null,
      variationType: null,
      variationValue: null,
      variationLabel: null,
    },
  };
};
