import {
  buildVideoStartRequest,
  hasPendingVeoOperation,
} from '../videoGenerationRequest';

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
