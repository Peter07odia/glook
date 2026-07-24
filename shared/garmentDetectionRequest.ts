export type GarmentDetectionSourceLike = {
  imageUrl: string;
};

export type GarmentDetectionRequest = {
  imageUrl?: string;
  imageUrls?: string[];
  sources?: GarmentDetectionSourceLike[];
};

function uniqueNonEmptyStrings(values: unknown[]): string[] {
  return Array.from(new Set(
    values.filter((value): value is string => (
      typeof value === 'string' && value.trim().length > 0
    )),
  ));
}

/**
 * Build the payload understood by the currently deployed Edge Function.
 * Source authorization remains client-side metadata; the existing endpoint
 * contract accepts the corresponding image URL array.
 */
export function buildGarmentDetectionRequest(
  sources: GarmentDetectionSourceLike[],
): Pick<GarmentDetectionRequest, 'imageUrls'> {
  return {
    imageUrls: uniqueNonEmptyStrings(sources.map((source) => source.imageUrl)),
  };
}

/**
 * Read both the established URL payload and the structured-source payload.
 * Supporting both shapes keeps rolling client/server deployments compatible.
 */
export function extractGarmentDetectionImageUrls(body: unknown): string[] {
  if (!body || typeof body !== 'object') return [];

  const request = body as GarmentDetectionRequest;
  const imageUrls = Array.isArray(request.imageUrls)
    ? uniqueNonEmptyStrings(request.imageUrls)
    : [];
  if (imageUrls.length) return imageUrls;

  const sourceUrls = Array.isArray(request.sources)
    ? uniqueNonEmptyStrings(request.sources.map((source) => source?.imageUrl))
    : [];
  if (sourceUrls.length) return sourceUrls;

  return uniqueNonEmptyStrings([request.imageUrl]);
}
