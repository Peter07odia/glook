export interface VeoRuntimeConfig {
  model: 'veo-3.1-fast-generate-preview';
  resolution: '1080p';
  aspectRatio: '9:16';
  durationSeconds: 8;
  numberOfVideos: 1;
}

export interface VeoProviderCostBoundary {
  providerAccepted: boolean;
  shouldRefundReservation: boolean;
}

/**
 * A successful provider HTTP response is the conservative billable boundary.
 * Response parsing and operation-name validation happen after that boundary,
 * so those failures must not automatically refund a potentially running job.
 */
export const resolveVeoProviderCostBoundary = (
  responseOk: boolean,
): VeoProviderCostBoundary => ({
  providerAccepted: responseOk,
  shouldRefundReservation: !responseOk,
});

export function resolveVeoRuntimeConfig(
  env: Record<string, string | undefined>,
): VeoRuntimeConfig {
  const model = env.VEO_VIDEO_MODEL ?? 'veo-3.1-fast-generate-preview';
  if (model !== 'veo-3.1-fast-generate-preview') {
    throw new Error(`Unsupported VEO_VIDEO_MODEL: ${model}`);
  }

  const resolution = env.VEO_VIDEO_RESOLUTION ?? '1080p';
  if (resolution !== '1080p') {
    throw new Error(`Unsupported VEO_VIDEO_RESOLUTION: ${resolution}`);
  }

  const aspectRatio = env.VEO_VIDEO_ASPECT_RATIO ?? '9:16';
  if (aspectRatio !== '9:16') {
    throw new Error(`Unsupported VEO_VIDEO_ASPECT_RATIO: ${aspectRatio}`);
  }

  const durationSeconds = Number(env.VEO_VIDEO_DURATION_SECONDS ?? '8');
  if (durationSeconds !== 8) {
    throw new Error(`Unsupported VEO_VIDEO_DURATION_SECONDS: ${durationSeconds}`);
  }

  return {
    model,
    resolution,
    aspectRatio,
    durationSeconds,
    numberOfVideos: 1,
  };
}

export function buildVeoPayload(args: {
  prompt: string;
  image: { mimeType: string; data: string };
  config: VeoRuntimeConfig;
}) {
  return {
    instances: [{
      prompt: args.prompt,
      image: {
        bytesBase64Encoded: args.image.data,
        mimeType: args.image.mimeType,
      },
    }],
    parameters: {
      aspectRatio: args.config.aspectRatio,
      durationSeconds: args.config.durationSeconds,
      resolution: args.config.resolution,
      numberOfVideos: args.config.numberOfVideos,
    },
  };
}
