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
  variation: CanonicalVariationRow | null;
}

interface CanonicalVideoSource {
  imageUrl: string;
  originalImageUrl: string;
  variationId: string | null;
  variationType: string | null;
  variationValue: string | null;
  variationLabel: string | null;
}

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
        originalImageUrl: parentImageUrl ?? variationImageUrl,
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
  if (requestedImageUrl !== parentImageUrl) {
    return {
      ok: false,
      code: 'VIDEO_SOURCE_MISMATCH',
      message: 'Requested image does not match the try-on result',
    };
  }

  return {
    ok: true,
    source: {
      imageUrl: parentImageUrl,
      originalImageUrl: parentImageUrl,
      variationId: null,
      variationType: null,
      variationValue: null,
      variationLabel: null,
    },
  };
};
