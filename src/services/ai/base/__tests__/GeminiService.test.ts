const mockInvoke = jest.fn();

jest.mock('expo/fetch', () => ({ fetch: jest.fn(() => Promise.reject(new Error('no network in tests'))) }));

jest.mock('../../../../lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn(async () => ({ data: { session: { access_token: 't' } } })) },
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
  },
}));

describe('GeminiService transient capacity handling', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env.EXPO_PUBLIC_GEMINI_RETRY_DELAY_MS = '0';
    mockInvoke.mockReset();
  });

  it('falls back to Flash-Lite when Flash returns a transient failure', async () => {
    mockInvoke
      .mockResolvedValueOnce({ data: null, error: { context: { status: 502 } } })
      .mockResolvedValueOnce({
        data: {
          candidates: [
            { content: { parts: [{ text: 'Try a clean navy suit with polished loafers.' }] }, finishReason: 'STOP' },
          ],
          usageMetadata: { totalTokenCount: 12 },
        },
        error: null,
      });

    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();

    const response = await service.processMessage({
      message: 'I need an outfit for a wedding.',
      userId: 'test-user',
    });

    expect(response.message).toBe('Try a clean navy suit with polished loafers.');
    expect(response.metadata.model).toBe('gemini-2.5-flash-lite');
    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(mockInvoke).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/^gemini-chat/),
      expect.objectContaining({ body: expect.objectContaining({ model: 'gemini-2.5-flash' }) }),
    );
    expect(mockInvoke).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/^gemini-chat/),
      expect.objectContaining({ body: expect.objectContaining({ model: 'gemini-2.5-flash-lite' }) }),
    );
  });

  it('chat replies ask for no thinking, streamed and fallback, so a "hi" answers fast', async () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon';
    mockInvoke.mockResolvedValueOnce({
      data: { candidates: [{ content: { parts: [{ text: 'Hi! What are we styling today?' }] }, finishReason: 'STOP' }] },
      error: null,
    });

    const { GeminiService } = require('../GeminiService');
    const { fetch: expoFetch } = require('expo/fetch');
    const service = new GeminiService();
    await service.streamMessage({ message: 'hi', userId: 'u' }, { onChunk: () => {}, onComplete: () => {} });

    const streamedBody = JSON.parse((expoFetch as jest.Mock).mock.calls.at(-1)[1].body);
    expect(streamedBody.config).toEqual(expect.objectContaining({ thinkingConfig: { thinkingBudget: 0 } }));
    expect(mockInvoke).toHaveBeenCalledWith(
      expect.stringMatching(/^gemini-chat/),
      expect.objectContaining({
        body: expect.objectContaining({ config: expect.objectContaining({ thinkingConfig: { thinkingBudget: 0 } }) }),
      }),
    );
  });

  it('labels each request with the feature that made it, so logs show where calls come from', async () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon';
    mockInvoke.mockResolvedValue({
      data: { candidates: [{ content: { parts: [{ text: '{"summary":"","facts":[]}' }] }, finishReason: 'STOP' }] },
      error: null,
    });
    const { GeminiService } = require('../GeminiService');
    const { fetch: expoFetch } = require('expo/fetch');

    await new GeminiService('memory').generateStructuredSingleTurn('p', { type: 'object' });
    expect(mockInvoke.mock.calls.at(-1)[0]).toBe('gemini-chat?purpose=memory');

    await new GeminiService().streamMessage({ message: 'hi', userId: 'u' }, { onChunk: () => {}, onComplete: () => {} });
    expect((expoFetch as jest.Mock).mock.calls.at(-1)[0]).toBe('https://example.test/functions/v1/gemini-chat?purpose=chat');
  });

  it('requests and parses schema-constrained JSON output', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: {
        candidates: [{ content: { parts: [{ text: '{"days":[]}' }] }, finishReason: 'STOP' }],
      },
      error: null,
    });

    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();
    const schema = {
      type: 'object',
      properties: { days: { type: 'array', items: { type: 'object' } } },
      required: ['days'],
    };

    await expect(service.generateStructuredSingleTurn('Plan it', schema)).resolves.toEqual({ days: [] });
    expect(mockInvoke).toHaveBeenCalledWith(
      expect.stringMatching(/^gemini-chat/),
      expect.objectContaining({
        body: expect.objectContaining({
          config: expect.objectContaining({
            responseMimeType: 'application/json',
            responseSchema: schema,
          }),
        }),
      }),
    );
  });

  it('forwards caller generation config such as a disabled thinking budget', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: {
        candidates: [{ content: { parts: [{ text: '{"days":[]}' }] }, finishReason: 'STOP' }],
      },
      error: null,
    });

    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();

    await expect(service.generateStructuredSingleTurn(
      'Plan it',
      { type: 'object' },
      undefined,
      6000,
      { thinkingConfig: { thinkingBudget: 0 } },
    )).resolves.toEqual({ days: [] });
    expect(mockInvoke).toHaveBeenCalledWith(
      expect.stringMatching(/^gemini-chat/),
      expect.objectContaining({
        body: expect.objectContaining({
          config: expect.objectContaining({
            maxOutputTokens: 6000,
            thinkingConfig: { thinkingBudget: 0 },
          }),
        }),
      }),
    );
  });

  it('rejects malformed structured output', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: { candidates: [{ content: { parts: [{ text: 'not json' }] } }] },
      error: null,
    });
    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();

    await expect(service.generateStructuredSingleTurn('Plan it', { type: 'object' }))
      .rejects.toThrow(/valid JSON/i);
  });

  it('retries truncated structured output once with a larger output budget', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        data: {
          candidates: [
            { content: { parts: [{ text: '{"days":[{"date":"2026-06-27"' }] }, finishReason: 'MAX_TOKENS' },
          ],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          candidates: [{ content: { parts: [{ text: '{"days":[]}' }] }, finishReason: 'STOP' }],
        },
        error: null,
      });

    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();

    await expect(service.generateStructuredSingleTurn(
      'Plan it',
      { type: 'object' },
      undefined,
      6000,
    )).resolves.toEqual({ days: [] });
    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(mockInvoke).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/^gemini-chat/),
      expect.objectContaining({
        body: expect.objectContaining({
          config: expect.objectContaining({ maxOutputTokens: 12000 }),
        }),
      }),
    );
  });
});
