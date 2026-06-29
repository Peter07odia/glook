export type VideoVariationType = 'base' | 'pose' | 'scene' | 'color' | 'look';

export interface VideoVariationMetadata {
  variationId?: string | null;
  variationType?: VideoVariationType | null;
  variationValue?: string | null;
  variationLabel?: string | null;
}

export interface VideoStartRequest {
  action: 'start';
  tryOnResultId: string;
  imageUrl: string;
  variationId: string | null;
  variationType: VideoVariationType | null;
  variationValue: string | null;
  variationLabel: string | null;
}

export function buildVideoStartRequest(
  tryOnResultId: string,
  imageUrl: string,
  variation: VideoVariationMetadata,
): VideoStartRequest {
  return {
    action: 'start',
    tryOnResultId,
    imageUrl,
    variationId: variation.variationId ?? null,
    variationType: variation.variationType ?? null,
    variationValue: variation.variationValue ?? null,
    variationLabel: variation.variationLabel ?? null,
  };
}

export function hasPendingVeoOperation(input: unknown): boolean {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return false;
  }

  const result = input as Record<string, unknown>;
  if (result.result_video_url) {
    return false;
  }

  const metadata = result.processing_metadata;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return false;
  }

  const processingMetadata = metadata as Record<string, unknown>;
  return processingMetadata.video_generation_status === 'processing'
    && typeof processingMetadata.veo_operation_name === 'string'
    && processingMetadata.veo_operation_name.trim().length > 0;
}
