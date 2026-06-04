import { extractGeminiItemSafety } from './safety';

describe('flat-lay item safety extraction', () => {
  it('marks promptFeedback blockReason as blocked', () => {
    const safety = extractGeminiItemSafety({
      promptFeedback: {
        blockReason: 'PROHIBITED_CONTENT',
      },
    });

    expect(safety.status).toBe('blocked');
    expect(safety.reason).toBe('PROHIBITED_CONTENT');
    expect(safety.metadata.blockReason).toBe('PROHIBITED_CONTENT');
  });

  it('marks candidate finishReason image safety as blocked', () => {
    const safety = extractGeminiItemSafety({
      candidates: [
        {
          finishReason: 'IMAGE_SAFETY',
        },
      ],
    });

    expect(safety.status).toBe('blocked');
    expect(safety.reason).toBe('IMAGE_SAFETY');
    expect(safety.metadata.finishReason).toBe('IMAGE_SAFETY');
  });

  it('marks normal Gemini responses as allowed', () => {
    const safety = extractGeminiItemSafety({
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'abc' } }] },
        },
      ],
    });

    expect(safety.status).toBe('allowed');
    expect(safety.reason).toBeNull();
  });
});
