import {
  buildVideoCheckRequest,
  buildVideoStartRequest,
  getVideoGenerationRecovery,
  hasPendingVeoOperation,
  parseVideoGenerationStartMetadata,
  shouldResumePendingVeoResult,
  VIDEO_POLL_MAX_ATTEMPTS,
} from '../videoGenerationRequest';

describe('video polling configuration', () => {
  it('allows ten minutes at the five-second polling cadence', () => {
    expect(VIDEO_POLL_MAX_ATTEMPTS).toBe(120);
  });
});

describe('buildVideoCheckRequest', () => {
  const recovery = {
    operationName: 'operations/veo-123',
    recoveryToken: 'signed-token',
    operationPersisted: false,
  } as const;

  it('includes signed recovery data while metadata lacks an operation', () => {
    expect(buildVideoCheckRequest('result-1', {}, recovery)).toEqual({
      action: 'check',
      tryOnResultId: 'result-1',
      operationName: 'operations/veo-123',
      recoveryToken: 'signed-token',
    });
  });

  it('never sends a client operation override after metadata has healed', () => {
    expect(buildVideoCheckRequest('result-1', {
      veo_operation_name: 'operations/persisted',
    }, recovery)).toEqual({
      action: 'check',
      tryOnResultId: 'result-1',
    });
  });

  it('uses the normal check body when no recovery data exists', () => {
    expect(buildVideoCheckRequest('result-1', {}, undefined)).toEqual({
      action: 'check',
      tryOnResultId: 'result-1',
    });
  });
});

describe('parseVideoGenerationStartMetadata', () => {
  it('retains top-level fields when operation persistence failed', () => {
    expect(parseVideoGenerationStartMetadata({
      operationName: 'operations/veo-123',
      recoveryToken: 'signed-token',
      operationPersisted: false,
    })).toEqual({
      operationName: 'operations/veo-123',
      recoveryToken: 'signed-token',
      operationPersisted: false,
    });
  });

  it('retains the normal persisted operation contract without manufacturing a token', () => {
    expect(parseVideoGenerationStartMetadata({
      operationName: 'operations/veo-123',
      operationPersisted: true,
    })).toEqual({
      operationName: 'operations/veo-123',
      operationPersisted: true,
    });
  });

  it('retains partial optional fields but does not authorize incomplete recovery', () => {
    const metadata = parseVideoGenerationStartMetadata({
      operationName: 'operations/veo-123',
      operationPersisted: false,
    });

    expect(metadata).toEqual({
      operationName: 'operations/veo-123',
      operationPersisted: false,
    });
    expect(getVideoGenerationRecovery(metadata)).toBeUndefined();
  });

  it('constructs recovery only from a failed persistence response with both strings', () => {
    expect(getVideoGenerationRecovery({
      operationName: 'operations/veo-123',
      recoveryToken: 'signed-token',
      operationPersisted: false,
    })).toEqual({
      operationName: 'operations/veo-123',
      recoveryToken: 'signed-token',
      operationPersisted: false,
    });
  });
});

describe('buildVideoStartRequest', () => {
  it('builds the exact backend-owned start request', () => {
    expect(buildVideoStartRequest('result-1', 'https://images/look.png', {
      variationId: 'variation-1',
      variationType: 'scene',
      variationValue: 'rooftop',
      variationLabel: 'Rooftop',
    })).toEqual({
      action: 'start',
      tryOnResultId: 'result-1',
      imageUrl: 'https://images/look.png',
      variationId: 'variation-1',
      variationType: 'scene',
      variationValue: 'rooftop',
      variationLabel: 'Rooftop',
    });
  });

  it('uses null defaults for missing variation metadata', () => {
    expect(buildVideoStartRequest('result-1', 'https://images/look.png', {})).toEqual({
      action: 'start',
      tryOnResultId: 'result-1',
      imageUrl: 'https://images/look.png',
      variationId: null,
      variationType: null,
      variationValue: null,
      variationLabel: null,
    });
  });

  it('does not send client-owned creative or render settings', () => {
    const body = buildVideoStartRequest('result-1', 'https://images/look.png', {});

    expect(body).not.toHaveProperty('prompt');
    expect(body).not.toHaveProperty('aspectRatio');
    expect(body).not.toHaveProperty('durationSeconds');
    expect(body).not.toHaveProperty('sceneDescription');
    expect(body).not.toHaveProperty('targetGender');
  });
});

describe('hasPendingVeoOperation', () => {
  const pendingResult = {
    result_video_url: null,
    processing_metadata: {
      video_generation_status: 'processing',
      veo_operation_name: 'operations/veo-123',
    },
  };

  it('returns true for a result with an active Veo operation and no video', () => {
    expect(hasPendingVeoOperation(pendingResult)).toBe(true);
  });

  it.each([
    ['video already exists', { ...pendingResult, result_video_url: 'https://videos/clip.mp4' }],
    ['status is not processing', {
      ...pendingResult,
      processing_metadata: { ...pendingResult.processing_metadata, video_generation_status: 'completed' },
    }],
    ['operation is missing', {
      ...pendingResult,
      processing_metadata: { video_generation_status: 'processing' },
    }],
    ['operation is empty', {
      ...pendingResult,
      processing_metadata: { ...pendingResult.processing_metadata, veo_operation_name: '' },
    }],
    ['operation is whitespace', {
      ...pendingResult,
      processing_metadata: { ...pendingResult.processing_metadata, veo_operation_name: '   ' },
    }],
    ['input is null', null],
    ['input is an array', []],
    ['metadata is malformed', { result_video_url: null, processing_metadata: 'processing' }],
  ])('returns false when %s', (_label, input) => {
    expect(hasPendingVeoOperation(input)).toBe(false);
  });
});

describe('shouldResumePendingVeoResult', () => {
  it('becomes resumable when the same processing result gains an operation name', () => {
    const resumedIds = new Set<string>();
    const result: {
      id: string;
      result_video_url: string | null;
      processing_metadata: {
        video_generation_status: string;
        veo_operation_name?: string;
      };
    } = {
      id: 'result-1',
      result_video_url: null,
      processing_metadata: { video_generation_status: 'processing' },
    };

    expect(shouldResumePendingVeoResult(result, resumedIds)).toBe(false);

    result.processing_metadata = {
      video_generation_status: 'processing',
      veo_operation_name: ' operations/veo-123 ',
    };
    expect(shouldResumePendingVeoResult(result, resumedIds)).toBe(true);

    resumedIds.add(result.id);
    expect(shouldResumePendingVeoResult(result, resumedIds)).toBe(false);
  });
});

describe('per-variation videos', () => {
  const { getVariationVideoUrl, getSourceVideoUrl, isPendingVideoForOtherVariation } =
    jest.requireActual('../videoGenerationRequest') as typeof import('../videoGenerationRequest');

  const base = { id: 'base-1', variation_type: 'base', image_url: 'https://i/base.png', video_url: 'https://v/base.mp4' };
  const scene = { id: 'scene-1', variation_type: 'scene', image_url: 'https://i/scene.png', video_url: null };
  const color = { id: 'color-1', variation_type: 'color', image_url: 'https://i/red.png', video_url: 'https://v/red.mp4' };

  it('gives each variation its own video', () => {
    const result = { result_video_url: 'https://v/red.mp4', processing_metadata: { video_variation_id: 'color-1' }, variations: [base, scene, color] };
    expect(getVariationVideoUrl(result, base)).toBe('https://v/base.mp4');
    expect(getVariationVideoUrl(result, color)).toBe('https://v/red.mp4');
    expect(getVariationVideoUrl(result, scene)).toBeNull();
  });

  it('lets a variation without a video get one even when another variation has a video', () => {
    const result = { result_video_url: 'https://v/base.mp4', processing_metadata: {}, variations: [base, scene] };
    expect(getSourceVideoUrl(result, 'scene-1')).toBeNull();
    expect(getSourceVideoUrl(result, null)).toBe('https://v/base.mp4');
  });

  it('matches an older shared video to the variation it was made from', () => {
    const legacy = (metadata: Record<string, unknown>) => ({
      result_video_url: 'https://v/old.mp4',
      processing_metadata: metadata,
      variations: [{ ...base, video_url: null }, scene],
    });
    expect(getSourceVideoUrl(legacy({ video_variation_id: 'scene-1' }), 'scene-1')).toBe('https://v/old.mp4');
    expect(getSourceVideoUrl(legacy({ video_variation_id: 'scene-1' }), null)).toBeNull();
    expect(getSourceVideoUrl(legacy({}), null)).toBe('https://v/old.mp4');
    expect(getSourceVideoUrl(legacy({}), 'scene-1')).toBeNull();
    expect(getVariationVideoUrl(legacy({ video_variation_id: 'scene-1' }), { id: 'copy', metadata: { sourceVariationId: 'scene-1' } })).toBe('https://v/old.mp4');
  });

  it('falls back to the try-on image as the original look when no base row exists', () => {
    expect(getSourceVideoUrl({ result_video_url: 'https://v/old.mp4', processing_metadata: {}, variations: [] }, null)).toBe('https://v/old.mp4');
  });

  it('spots a running job for a different variation only', () => {
    const pending = (variationId: string | null) => ({
      processing_metadata: { video_generation_status: 'processing', veo_operation_name: 'v1_abc', video_variation_id: variationId },
    });
    expect(isPendingVideoForOtherVariation(pending('scene-1'), 'color-1')).toBe(true);
    expect(isPendingVideoForOtherVariation(pending('scene-1'), null)).toBe(true);
    expect(isPendingVideoForOtherVariation(pending('scene-1'), 'scene-1')).toBe(false);
    expect(isPendingVideoForOtherVariation(pending(null), null)).toBe(false);
    expect(isPendingVideoForOtherVariation({ processing_metadata: { video_generation_status: 'completed' } }, 'x')).toBe(false);
  });
});
