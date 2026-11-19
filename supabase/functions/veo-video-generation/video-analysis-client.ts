import {
  normalizeVideoAnalysis,
  type VideoImageAnalysis,
} from './video-director.ts';

type VideoAnalysisFetchResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

type VideoAnalysisRequestInit = {
  method: 'POST';
  headers: Record<string, string>;
  body: string;
};

export type VideoAnalysisFetch = (
  url: string,
  init: VideoAnalysisRequestInit,
) => Promise<VideoAnalysisFetchResponse>;

export type AnalyzeVideoSourceArgs = {
  apiKey: string;
  image: {
    mimeType: string;
    data: string;
  };
  model?: string;
  baseUrl?: string;
  fetchImpl?: VideoAnalysisFetch;
};

export class VideoAnalysisHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Video analysis request failed with HTTP status ${status}`);
    this.name = 'VideoAnalysisHttpError';
    this.status = status;
  }
}

export class VideoAnalysisMissingTextError extends Error {
  constructor() {
    super('Video analysis response did not contain text');
    this.name = 'VideoAnalysisMissingTextError';
  }
}

export class VideoAnalysisMalformedJsonError extends Error {
  constructor() {
    super('Video analysis response contained malformed JSON');
    this.name = 'VideoAnalysisMalformedJsonError';
  }
}

const ANALYSIS_INSTRUCTION = [
  'Analyze this source image and report only visible motion constraints for fashion-video direction.',
  'Do not identify or recognize the person, and do not infer who they are.',
  'Report only the visible framing, stance, footwear category, garment motion, available movement space, hand risk, motion risk, and confidence.',
  'Classify footwear as unknown whenever feet or footwear are cropped, occluded, obscured, or not clearly visible.',
  'Also list the outfit: every visible garment and accessory, outermost layer first, one short entry each with its exact colours, colour blocks, patterns, graphics and fastenings.',
  'Include layers that are only partly visible and describe exactly the parts that show (for example "hoodie under the jacket: white hood, navy body with a royal-blue band at the hem"). Do not guess hidden parts.',
].join(' ');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    framing: {
      type: 'string',
      enum: ['full_body', 'three_quarter', 'portrait', 'seated', 'unknown'],
    },
    stance: {
      type: 'string',
      enum: ['stable_parallel', 'crossed_legs', 'walking', 'seated', 'unknown'],
    },
    footwear: {
      type: 'string',
      enum: ['heels', 'flats', 'athletic', 'unknown'],
    },
    garment_motion: {
      type: 'string',
      enum: ['fitted', 'structured', 'flowy', 'layered', 'unknown'],
    },
    movement_space: {
      type: 'string',
      enum: ['ample', 'limited', 'unknown'],
    },
    hands_risk: {
      type: 'string',
      enum: ['low', 'medium', 'high'],
    },
    motion_risk: {
      type: 'string',
      enum: ['low', 'medium', 'high'],
    },
    confidence: {
      type: 'number',
      minimum: 0,
      maximum: 1,
    },
    outfit: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'framing',
    'stance',
    'footwear',
    'garment_motion',
    'movement_space',
    'hands_risk',
    'motion_risk',
    'confidence',
    'outfit',
  ],
};

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null
    ? value as Record<string, unknown>
    : undefined;

const extractText = (payload: unknown): string => {
  const response = asRecord(payload);
  const candidates = response?.candidates;
  if (!Array.isArray(candidates)) return '';

  const firstCandidate = asRecord(candidates[0]);
  const content = asRecord(firstCandidate?.content);
  const parts = content?.parts;
  if (!Array.isArray(parts)) return '';

  return parts
    .map((part) => asRecord(part)?.text)
    .filter((text): text is string => typeof text === 'string')
    .join('');
};

export const analyzeVideoSource = async ({
  apiKey,
  image,
  model = 'gemini-2.5-flash',
  baseUrl = 'https://generativelanguage.googleapis.com/v1beta',
  fetchImpl = fetch as VideoAnalysisFetch,
}: AnalyzeVideoSourceArgs): Promise<VideoImageAnalysis> => {
  const response = await fetchImpl(`${baseUrl}/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { text: ANALYSIS_INSTRUCTION },
          { inlineData: image },
        ],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseModalities: ['TEXT'],
        temperature: 0.1,
        responseSchema: RESPONSE_SCHEMA,
      },
    }),
  });

  if (!response.ok) {
    throw new VideoAnalysisHttpError(response.status);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new VideoAnalysisMalformedJsonError();
  }

  const text = extractText(payload);
  if (text.trim().length === 0) {
    throw new VideoAnalysisMissingTextError();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new VideoAnalysisMalformedJsonError();
  }

  return normalizeVideoAnalysis(parsed);
};
