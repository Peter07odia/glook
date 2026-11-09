export const OMNI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const OMNI_API_REVISION = '2026-05-20';
const DEFAULT_OMNI_MODEL = 'gemini-omni-1.2-flash';
const DEFAULT_VIDEO_MIME_TYPE = 'video/mp4';

export interface OmniRuntimeConfig {
  model: string;
  resolution: '1080p';
  aspectRatio: '9:16';
  durationSeconds: 8;
}

export interface VideoProviderCostBoundary {
  providerAccepted: boolean;
  shouldRefundReservation: boolean;
}

export interface OmniVideoOutput {
  data: string | null;
  uri: string | null;
  mimeType: string;
}

export type OmniInteractionResult =
  | { state: 'processing' }
  | { state: 'completed'; video: OmniVideoOutput }
  | { state: 'failed'; code: string; message: string };

/**
 * A successful provider HTTP response is the conservative billable boundary.
 * Response parsing and id validation happen after that boundary, so those
 * failures must not automatically refund a potentially running job.
 */
export const resolveVideoProviderCostBoundary = (
  responseOk: boolean,
): VideoProviderCostBoundary => ({
  providerAccepted: responseOk,
  shouldRefundReservation: !responseOk,
});

export function resolveOmniRuntimeConfig(
  env: Record<string, string | undefined>,
): OmniRuntimeConfig {
  const model = env.OMNI_VIDEO_MODEL?.trim() || DEFAULT_OMNI_MODEL;
  if (!/^gemini-omni-[a-z0-9.-]+$/u.test(model)) {
    throw new Error(`Unsupported OMNI_VIDEO_MODEL: ${model}`);
  }

  return {
    model,
    resolution: '1080p',
    aspectRatio: '9:16',
    durationSeconds: 8,
  };
}

export const buildOmniHeaders = (apiKey: string): Record<string, string> => ({
  'x-goog-api-key': apiKey,
  'Content-Type': 'application/json',
  'Api-Revision': OMNI_API_REVISION,
});

export function buildOmniInteractionPayload(args: {
  prompt: string;
  image: { mimeType: string; data: string };
  config: OmniRuntimeConfig;
}) {
  return {
    model: args.config.model,
    // Generation can outlast an Edge Function request, so it runs in the
    // background and the existing check action polls for the result.
    background: true,
    input: [
      { type: 'image', data: args.image.data, mime_type: args.image.mimeType },
      { type: 'text', text: args.prompt },
    ],
    response_format: {
      type: 'video',
      aspect_ratio: args.config.aspectRatio,
      resolution: args.config.resolution,
      duration: `${args.config.durationSeconds}s`,
    },
  };
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;

const asNonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

const findVideoOutput = (steps: unknown): OmniVideoOutput | null => {
  if (!Array.isArray(steps)) return null;

  for (const step of steps) {
    const content = asRecord(step)?.content;
    if (!Array.isArray(content)) continue;

    for (const part of content) {
      const record = asRecord(part);
      if (record?.type !== 'video') continue;

      const data = asNonEmptyString(record.data);
      const uri = asNonEmptyString(record.uri);
      if (data || uri) {
        return {
          data,
          uri,
          mimeType: asNonEmptyString(record.mime_type) ?? DEFAULT_VIDEO_MIME_TYPE,
        };
      }
    }
  }

  return null;
};

export function parseOmniInteraction(payload: unknown): OmniInteractionResult {
  const interaction = asRecord(payload);
  const status = asNonEmptyString(interaction?.status);

  if (!status || status === 'in_progress') {
    return { state: 'processing' };
  }

  if (status === 'completed') {
    const video = findVideoOutput(interaction?.steps);
    return video
      ? { state: 'completed', video }
      : {
        state: 'failed',
        code: 'VIDEO_OUTPUT_MISSING',
        message: 'Video generation completed but no video was returned',
      };
  }

  const errors = interaction?.errors;
  const firstError = Array.isArray(errors) ? asRecord(errors[0]) : null;
  return {
    state: 'failed',
    code: asNonEmptyString(firstError?.code) ?? 'VIDEO_INTERACTION_NOT_COMPLETED',
    message: asNonEmptyString(firstError?.message) ?? `Video generation ended with status ${status}`,
  };
}

export function decodeBase64Video(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
