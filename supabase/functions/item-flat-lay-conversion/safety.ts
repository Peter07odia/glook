export type ItemSafetyStatus = 'allowed' | 'blocked';

export interface GeminiItemSafety {
  status: ItemSafetyStatus;
  reason: string | null;
  metadata: {
    provider: 'gemini';
    checkedAt: string;
    blockReason: string | null;
    finishReason: string | null;
    safetyRatings: unknown[];
  };
}

const BLOCKING_REASONS = new Set([
  'SAFETY',
  'IMAGE_SAFETY',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'RECITATION',
  'SPII',
]);

function normalizeReason(value: unknown): string | null {
  return typeof value === 'string' && value.trim()
    ? value.trim().toUpperCase()
    : null;
}

export function isBlockingGeminiReason(reason: string | null): boolean {
  return reason !== null && BLOCKING_REASONS.has(reason);
}

export function extractGeminiItemSafety(response: any): GeminiItemSafety {
  const blockReason = normalizeReason(response?.promptFeedback?.blockReason);
  const firstCandidate = Array.isArray(response?.candidates)
    ? response.candidates[0]
    : null;
  const finishReason = normalizeReason(firstCandidate?.finishReason);
  const safetyRatings = [
    ...(Array.isArray(response?.promptFeedback?.safetyRatings)
      ? response.promptFeedback.safetyRatings
      : []),
    ...(Array.isArray(firstCandidate?.safetyRatings)
      ? firstCandidate.safetyRatings
      : []),
  ];

  const blockingReason = blockReason || (isBlockingGeminiReason(finishReason) ? finishReason : null);

  return {
    status: blockingReason ? 'blocked' : 'allowed',
    reason: blockingReason,
    metadata: {
      provider: 'gemini',
      checkedAt: new Date().toISOString(),
      blockReason,
      finishReason,
      safetyRatings,
    },
  };
}
