import {
  buildOmniInteractionPayload,
  parseOmniInteraction,
  resolveOmniRuntimeConfig,
  resolveVideoProviderCostBoundary,
} from './omni-request';

describe('Omni request configuration', () => {
  it('uses the supported Omni model with the existing vertical 8-second output', () => {
    expect(resolveOmniRuntimeConfig({})).toEqual({
      model: 'gemini-omni-1.2-flash',
      resolution: '1080p',
      aspectRatio: '9:16',
      durationSeconds: 8,
    });
  });

  it('ignores the retired VEO_VIDEO_MODEL secret', () => {
    expect(resolveOmniRuntimeConfig({
      VEO_VIDEO_MODEL: 'veo-3.1-fast-generate-preview',
    }).model).toBe('gemini-omni-1.2-flash');
  });

  it('lets a secret move to a newer Omni model without a code change', () => {
    expect(resolveOmniRuntimeConfig({
      OMNI_VIDEO_MODEL: ' gemini-omni-1.3-flash ',
    }).model).toBe('gemini-omni-1.3-flash');
  });

  it('rejects a model that is not an Omni model', () => {
    expect(() => resolveOmniRuntimeConfig({
      OMNI_VIDEO_MODEL: 'veo-3.1-fast-generate-preview',
    })).toThrow('Unsupported OMNI_VIDEO_MODEL: veo-3.1-fast-generate-preview');
  });

  it('builds a background image-to-video interaction', () => {
    expect(buildOmniInteractionPayload({
      prompt: 'One small weight shift.',
      image: { mimeType: 'image/png', data: 'base64-image-data' },
      config: resolveOmniRuntimeConfig({}),
    })).toEqual({
      model: 'gemini-omni-1.2-flash',
      background: true,
      input: [
        { type: 'image', data: 'base64-image-data', mime_type: 'image/png' },
        { type: 'text', text: 'One small weight shift.' },
      ],
      response_format: {
        type: 'video',
        aspect_ratio: '9:16',
        resolution: '1080p',
        duration: '8s',
      },
    });
  });
});

describe('Omni interaction parsing', () => {
  it('keeps polling while the interaction is running', () => {
    expect(parseOmniInteraction({ id: 'v1_a', status: 'in_progress', steps: [] })).toEqual({
      state: 'processing',
    });
  });

  it('keeps polling when the status is missing instead of failing the job', () => {
    expect(parseOmniInteraction({ id: 'v1_a' })).toEqual({ state: 'processing' });
  });

  it('reads inline video data from the model output step', () => {
    expect(parseOmniInteraction({
      status: 'completed',
      steps: [
        { type: 'thought', content: [] },
        { type: 'model_output', content: [{ type: 'video', data: 'dmlkZW8=', mime_type: 'video/mp4' }] },
      ],
    })).toEqual({
      state: 'completed',
      video: { data: 'dmlkZW8=', uri: null, mimeType: 'video/mp4' },
    });
  });

  it('reads a video uri and defaults the mime type', () => {
    expect(parseOmniInteraction({
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'video', uri: 'https://files/video' }] }],
    })).toEqual({
      state: 'completed',
      video: { data: null, uri: 'https://files/video', mimeType: 'video/mp4' },
    });
  });

  it('fails a completed interaction that has no video', () => {
    expect(parseOmniInteraction({
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Sorry.' }] }],
    })).toEqual({
      state: 'failed',
      code: 'VIDEO_OUTPUT_MISSING',
      message: 'Video generation completed but no video was returned',
    });
  });

  it('reports the provider error on a failed interaction', () => {
    expect(parseOmniInteraction({
      status: 'failed',
      errors: [{ code: 'https://errors/safety', message: 'Blocked by safety policy' }],
    })).toEqual({
      state: 'failed',
      code: 'https://errors/safety',
      message: 'Blocked by safety policy',
    });
  });

  it.each(['cancelled', 'incomplete', 'requires_action', 'requires_continuation'])(
    'treats %s as a finished failure',
    (status) => {
      expect(parseOmniInteraction({ status, errors: [] })).toEqual({
        state: 'failed',
        code: 'VIDEO_INTERACTION_NOT_COMPLETED',
        message: `Video generation ended with status ${status}`,
      });
    },
  );
});

describe('video provider cost boundary', () => {
  it('refunds when the provider has not returned HTTP success', () => {
    expect(resolveVideoProviderCostBoundary(false)).toEqual({
      providerAccepted: false,
      shouldRefundReservation: true,
    });
  });

  it('does not refund after HTTP success even if response decoding later fails', () => {
    expect(resolveVideoProviderCostBoundary(true)).toEqual({
      providerAccepted: true,
      shouldRefundReservation: false,
    });
  });
});
