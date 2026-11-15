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

export const VIDEO_POLL_MAX_ATTEMPTS = 120;

export interface VideoGenerationRecovery {
  operationName: string;
  recoveryToken: string;
  operationPersisted: false;
}

/** Baseline used to distinguish a newly submitted job from an older failure. */
export interface VideoStartRecovery {
  previousRequestedAt: string | null;
}

export interface VideoGenerationStartMetadata {
  operationName?: string;
  recoveryToken?: string;
  operationPersisted?: boolean;
}

export interface VideoCheckRequest {
  action: 'check';
  tryOnResultId: string;
  operationName?: string;
  recoveryToken?: string;
}

export function parseVideoGenerationStartMetadata(input: unknown): VideoGenerationStartMetadata {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const value = input as Record<string, unknown>;
  const metadata: VideoGenerationStartMetadata = {};
  if (typeof value.operationName === 'string' && value.operationName) {
    metadata.operationName = value.operationName;
  }
  if (typeof value.recoveryToken === 'string' && value.recoveryToken) {
    metadata.recoveryToken = value.recoveryToken;
  }
  if (typeof value.operationPersisted === 'boolean') {
    metadata.operationPersisted = value.operationPersisted;
  }
  return metadata;
}

export function getVideoGenerationRecovery(
  input: VideoGenerationStartMetadata,
): VideoGenerationRecovery | undefined {
  if (
    input.operationPersisted !== false
    || !input.operationName
    || !input.recoveryToken
  ) return undefined;
  return {
    operationName: input.operationName,
    recoveryToken: input.recoveryToken,
    operationPersisted: false,
  };
}

export function buildVideoCheckRequest(
  tryOnResultId: string,
  processingMetadata: Record<string, unknown>,
  recovery?: VideoGenerationRecovery,
): VideoCheckRequest {
  const persistedOperation = processingMetadata.veo_operation_name;
  if (
    recovery
    && !(typeof persistedOperation === 'string' && persistedOperation.trim())
  ) {
    return {
      action: 'check',
      tryOnResultId,
      operationName: recovery.operationName,
      recoveryToken: recovery.recoveryToken,
    };
  }
  return { action: 'check', tryOnResultId };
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

export function shouldResumePendingVeoResult(
  input: unknown,
  resumedIds: ReadonlySet<string>,
): boolean {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const id = (input as Record<string, unknown>).id;
  return typeof id === 'string'
    && id.length > 0
    && !resumedIds.has(id)
    && hasPendingVeoOperation(input);
}
