const mockGenerateContent = jest.fn();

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
});
