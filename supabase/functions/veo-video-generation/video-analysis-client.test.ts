import {
  analyzeVideoSource,
  VideoAnalysisHttpError,
  VideoAnalysisMalformedJsonError,
  VideoAnalysisMissingTextError,
  type VideoAnalysisFetch,
} from './video-analysis-client';

type FetchResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

const geminiResponse = (textParts: string[]): FetchResponse => ({
  ok: true,
  status: 200,
  json: async () => ({
    candidates: [{
      content: {
        parts: textParts.map((text) => ({ text })),
      },
    }],
  }),
});

const fetchReturning = (response: FetchResponse) =>
  jest.fn<ReturnType<VideoAnalysisFetch>, Parameters<VideoAnalysisFetch>>(async () => response);

const validAnalysis = {
  framing: 'full_body',
  stance: 'stable_parallel',
  footwear: 'flats',
  garment_motion: 'flowy',
  movement_space: 'ample',
  hands_risk: 'low',
  motion_risk: 'medium',
  confidence: 0.91,
  outfit: ['blue varsity jacket with white sleeves', 'hoodie under the jacket: white hood, navy body'],
};

describe('analyzeVideoSource', () => {
  it('sends the Gemini structured-analysis request and returns its normalized analysis', async () => {
    const fetchImpl = fetchReturning(geminiResponse([JSON.stringify(validAnalysis)]));

    await expect(analyzeVideoSource({
      apiKey: 'private-api-key',
      image: { mimeType: 'image/webp', data: 'base64-source-image' },
      fetchImpl,
    })).resolves.toEqual(validAnalysis);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(init).toMatchObject({
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': 'private-api-key',
      },
    });

    const body = JSON.parse(String(init?.body));
    expect(body.contents).toHaveLength(1);
    expect(body.contents[0].role).toBe('user');
    expect(body.contents[0].parts[1]).toEqual({
      inlineData: { mimeType: 'image/webp', data: 'base64-source-image' },
    });
    const instruction = body.contents[0].parts[0].text;
    expect(instruction).toMatch(/do not identify or recognize the person/i);
    expect(instruction).toMatch(/only visible motion constraints/i);
    expect(instruction).toMatch(/fashion-video direction/i);
    expect(instruction).toMatch(
      /classify footwear as unknown whenever (?:the )?feet or footwear are cropped, occluded, obscured, or not clearly visible/i,
    );
    expect(instruction).toMatch(/outermost layer first/i);
    expect(instruction).toMatch(/only partly visible/i);

    expect(body.generationConfig).toEqual({
      responseMimeType: 'application/json',
      responseModalities: ['TEXT'],
      temperature: 0.1,
      responseSchema: {
        type: 'object',
        properties: {
          framing: { type: 'string', enum: ['full_body', 'three_quarter', 'portrait', 'seated', 'unknown'] },
          stance: { type: 'string', enum: ['stable_parallel', 'crossed_legs', 'walking', 'seated', 'unknown'] },
          footwear: { type: 'string', enum: ['heels', 'flats', 'athletic', 'unknown'] },
          garment_motion: { type: 'string', enum: ['fitted', 'structured', 'flowy', 'layered', 'unknown'] },
          movement_space: { type: 'string', enum: ['ample', 'limited', 'unknown'] },
          hands_risk: { type: 'string', enum: ['low', 'medium', 'high'] },
          motion_risk: { type: 'string', enum: ['low', 'medium', 'high'] },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          outfit: { type: 'array', items: { type: 'string' } },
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
      },
    });
  });

  it('uses custom model and base URL values', async () => {
    const fetchImpl = fetchReturning(geminiResponse([JSON.stringify(validAnalysis)]));

    await analyzeVideoSource({
      apiKey: 'key',
      image: { mimeType: 'image/png', data: 'image' },
      model: 'custom-model',
      baseUrl: 'https://gemini.example/v1',
      fetchImpl,
    });

    expect(fetchImpl.mock.calls[0][0]).toBe('https://gemini.example/v1/models/custom-model:generateContent');
  });

  it('normalizes invalid parsed values through the video director', async () => {
    const fetchImpl = fetchReturning(geminiResponse([JSON.stringify({
      ...validAnalysis,
      framing: 'wide',
      hands_risk: 'none',
      confidence: 4,
    })]));

    await expect(analyzeVideoSource({
      apiKey: 'key',
      image: { mimeType: 'image/jpeg', data: 'image' },
      fetchImpl,
    })).resolves.toEqual({
      ...validAnalysis,
      framing: 'unknown',
      hands_risk: 'high',
      confidence: 1,
    });
  });

  it('combines multiple candidate text parts before parsing JSON', async () => {
    const serialized = JSON.stringify(validAnalysis);
    const splitAt = Math.floor(serialized.length / 2);
    const fetchImpl = fetchReturning(geminiResponse([
      serialized.slice(0, splitAt),
      serialized.slice(splitAt),
    ]));

    await expect(analyzeVideoSource({
      apiKey: 'key',
      image: { mimeType: 'image/png', data: 'image' },
      fetchImpl,
    })).resolves.toEqual(validAnalysis);
  });

  it('throws a distinct error for malformed JSON', async () => {
    const fetchImpl = fetchReturning(geminiResponse(['{not-json']));

    await expect(analyzeVideoSource({
      apiKey: 'key',
      image: { mimeType: 'image/png', data: 'image' },
      fetchImpl,
    })).rejects.toBeInstanceOf(VideoAnalysisMalformedJsonError);
  });

  it('sanitizes failures while decoding a successful response body', async () => {
    const fetchImpl = fetchReturning({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('provider-secret response details');
      },
    });

    await expect(analyzeVideoSource({
      apiKey: 'key',
      image: { mimeType: 'image/png', data: 'image' },
      fetchImpl,
    })).rejects.toMatchObject({
      name: 'VideoAnalysisMalformedJsonError',
      message: 'Video analysis response contained malformed JSON',
    });
  });

  it('throws a distinct error when Gemini returns no text', async () => {
    const fetchImpl = fetchReturning({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ inlineData: {} }, { text: 2 }] } }] }),
    });

    await expect(analyzeVideoSource({
      apiKey: 'key',
      image: { mimeType: 'image/png', data: 'image' },
      fetchImpl,
    })).rejects.toBeInstanceOf(VideoAnalysisMissingTextError);
  });

  it('throws a sanitized status-bearing error for a non-2xx response', async () => {
    const fetchImpl = fetchReturning({
      ok: false,
      status: 429,
      json: async () => ({ secret: 'provider-response-secret' }),
    });

    const request = analyzeVideoSource({
      apiKey: 'private-api-key',
      image: { mimeType: 'image/png', data: 'image' },
      fetchImpl,
    });

    await expect(request).rejects.toMatchObject({
      name: 'VideoAnalysisHttpError',
      status: 429,
      message: 'Video analysis request failed with HTTP status 429',
    });
    await expect(request).rejects.toBeInstanceOf(VideoAnalysisHttpError);
    await expect(request).rejects.not.toMatchObject({
      message: expect.stringMatching(/private-api-key|provider-response-secret/),
    });
  });
});
