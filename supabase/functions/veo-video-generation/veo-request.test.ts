import {
  buildVeoPayload,
  resolveVeoProviderCostBoundary,
  resolveVeoRuntimeConfig,
} from './veo-request';

describe('Veo request configuration', () => {
  it('uses the approved Fast 1080p vertical defaults', () => {
    expect(resolveVeoRuntimeConfig({})).toEqual({
      model: 'veo-3.1-fast-generate-preview',
      resolution: '1080p',
      aspectRatio: '9:16',
      durationSeconds: 8,
      numberOfVideos: 1,
    });
  });

  it.each([
    ['VEO_VIDEO_MODEL', 'veo-3.1-generate-preview', 'veo-3.1-generate-preview'],
    ['VEO_VIDEO_RESOLUTION', '720p', '720p'],
    ['VEO_VIDEO_ASPECT_RATIO', '16:9', '16:9'],
    ['VEO_VIDEO_DURATION_SECONDS', '6', '6'],
    ['VEO_VIDEO_DURATION_SECONDS', 'eight', 'NaN'],
  ])('rejects unsupported %s values', (name, value, renderedValue) => {
    expect(() => resolveVeoRuntimeConfig({ [name]: value })).toThrow(
      `Unsupported ${name}: ${renderedValue}`,
    );
  });

  it('builds the exact documented image-to-video payload', () => {
    const config = resolveVeoRuntimeConfig({
      VEO_VIDEO_MODEL: 'veo-3.1-fast-generate-preview',
      VEO_VIDEO_RESOLUTION: '1080p',
      VEO_VIDEO_ASPECT_RATIO: '9:16',
      VEO_VIDEO_DURATION_SECONDS: '8',
    });

    expect(buildVeoPayload({
      prompt: 'Subtle editorial movement with realistic fabric physics.',
      image: {
        mimeType: 'image/webp',
        data: 'base64-image-data',
      },
      config,
    })).toEqual({
      instances: [{
        prompt: 'Subtle editorial movement with realistic fabric physics.',
        image: {
          bytesBase64Encoded: 'base64-image-data',
          mimeType: 'image/webp',
        },
      }],
      parameters: {
        aspectRatio: '9:16',
        durationSeconds: 8,
        resolution: '1080p',
        numberOfVideos: 1,
      },
    });
  });
});

describe('Veo provider cost boundary', () => {
  it('refunds when the provider has not returned HTTP success', () => {
    expect(resolveVeoProviderCostBoundary(false)).toEqual({
      providerAccepted: false,
      shouldRefundReservation: true,
    });
  });

  it('does not refund after HTTP success even if response decoding later fails', () => {
    expect(resolveVeoProviderCostBoundary(true)).toEqual({
      providerAccepted: true,
      shouldRefundReservation: false,
    });
  });
});
