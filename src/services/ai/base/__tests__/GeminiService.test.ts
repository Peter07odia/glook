const mockGenerateContent = jest.fn();

jest.mock('expo/fetch', () => ({ fetch: jest.fn(() => Promise.reject(new Error('no network in tests'))) }));

jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: {
      generateContent: mockGenerateContent
    }
  }))
}));

describe('GeminiService transient capacity handling', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env.EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY = 'AIza-test-key-for-jest';
    process.env.EXPO_PUBLIC_GEMINI_RETRY_DELAY_MS = '0';
    mockGenerateContent.mockReset();
  });

  it('falls back to Flash-Lite when Flash returns a transient 503', async () => {
    const overloaded = new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    ) as Error & { status?: number };
    overloaded.status = 503;

    mockGenerateContent
      .mockRejectedValueOnce(overloaded)
      .mockResolvedValueOnce({
        text: 'Try a clean navy suit with polished loafers.',
        candidates: [{ finishReason: 'STOP' }],
        usageMetadata: { totalTokenCount: 12 }
      });

    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();

    const response = await service.processMessage({
      message: 'I need an outfit for a wedding.',
      userId: 'test-user'
    });

    expect(response.message).toBe('Try a clean navy suit with polished loafers.');
    expect(response.metadata.model).toBe('gemini-2.5-flash-lite');
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(mockGenerateContent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ model: 'gemini-2.5-flash' })
    );
    expect(mockGenerateContent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ model: 'gemini-2.5-flash-lite' })
    );
  });

  it('requests and parses schema-constrained JSON output', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: '{"days":[]}',
      candidates: [{ finishReason: 'STOP' }],
    });

    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();
    const schema = {
      type: 'object',
      properties: { days: { type: 'array', items: { type: 'object' } } },
      required: ['days'],
    };

    await expect(service.generateStructuredSingleTurn('Plan it', schema)).resolves.toEqual({ days: [] });
    expect(mockGenerateContent).toHaveBeenCalledWith(expect.objectContaining({
      config: expect.objectContaining({
        responseMimeType: 'application/json',
        responseSchema: schema,
      }),
    }));
  });

  it('rejects malformed structured output', async () => {
    mockGenerateContent.mockResolvedValueOnce({ text: 'not json' });
    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();

    await expect(service.generateStructuredSingleTurn('Plan it', { type: 'object' }))
      .rejects.toThrow(/valid JSON/i);
  });

  it('retries truncated structured output once with a larger output budget', async () => {
    mockGenerateContent
      .mockResolvedValueOnce({
        text: '{"days":[{"date":"2026-06-27"',
        candidates: [{ finishReason: 'MAX_TOKENS' }],
      })
      .mockResolvedValueOnce({
        text: '{"days":[]}',
        candidates: [{ finishReason: 'STOP' }],
      });

    const { GeminiService } = require('../GeminiService');
    const service = new GeminiService();

    await expect(service.generateStructuredSingleTurn(
      'Plan it',
      { type: 'object' },
      undefined,
      6000,
    )).resolves.toEqual({ days: [] });
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(mockGenerateContent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        config: expect.objectContaining({ maxOutputTokens: 12000 }),
      }),
    );
  });
});
