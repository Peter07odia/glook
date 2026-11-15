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

describe('GeminiService.streamTurn', () => {
  const sse = (candidate: Record<string, unknown>) =>
    `data: ${JSON.stringify({ candidates: [candidate] })}\n\n`;

  /** A streaming Response whose reader hands out `chunks`, then waits (or ends when `end` is true). */
  const streamingResponse = (chunks: string[], { end = true, onRead }: { end?: boolean; onRead?: (i: number) => void } = {}) => {
    const encoder = new TextEncoder();
    let index = 0;
    return {
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: () => {
            onRead?.(index);
            if (index < chunks.length) return Promise.resolve({ done: false, value: encoder.encode(chunks[index++]) });
            return end ? Promise.resolve({ done: true, value: undefined }) : new Promise(() => {});
          },
          cancel: jest.fn(() => Promise.resolve()),
        }),
      },
    };
  };

  const setup = () => {
    jest.resetModules();
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon';
    process.env.EXPO_PUBLIC_GEMINI_RETRY_DELAY_MS = '0';
    mockInvoke.mockReset();
    const { GeminiService } = require('../GeminiService');
    const { fetch: expoFetch } = require('expo/fetch');
    return { service: new GeminiService(), expoFetch: expoFetch as jest.Mock };
  };

  const baseRequest = {
    systemInstruction: 'You are Gem.',
    contents: [{ role: 'user', parts: [{ text: 'outfit for dinner' }] }],
    tools: [{ functionDeclarations: [{ name: 'build_outfit', description: 'd', parameters: { type: 'object' } }] }],
  };

  it('streams text deltas to onText and returns the concatenated text', async () => {
    const { service, expoFetch } = setup();
    expoFetch.mockResolvedValueOnce(streamingResponse([
      sse({ content: { role: 'model', parts: [{ text: 'Here is ' }] } }),
      sse({ content: { role: 'model', parts: [{ text: 'a look.' }] }, finishReason: 'STOP' }),
    ]));
    const onText = jest.fn();

    const turn = await service.streamTurn({ ...baseRequest, onText });

    expect(onText.mock.calls).toEqual([['Here is ', 'Here is '], ['a look.', 'Here is a look.']]);
    expect(turn.text).toBe('Here is a look.');
    expect(turn.finishReason).toBe('STOP');
    expect(turn.aborted).toBe(false);
    expect(turn.functionCalls).toEqual([]);
  });

  it('captures a function call in functionCalls and keeps parts verbatim and in order', async () => {
    const { service, expoFetch } = setup();
    const callPart = { functionCall: { name: 'build_outfit', args: { occasion: 'dinner' } }, thoughtSignature: 'c2ln' };
    const frame = sse({ content: { role: 'model', parts: [{ text: 'One sec.' }, callPart] }, finishReason: 'STOP' });
    expoFetch.mockResolvedValueOnce(streamingResponse([frame.slice(0, 40), frame.slice(40)]));

    const turn = await service.streamTurn(baseRequest);

    expect(turn.parts).toEqual([{ text: 'One sec.' }, callPart]);
    expect(turn.functionCalls).toEqual([{ name: 'build_outfit', args: { occasion: 'dinner' } }]);
    expect(turn.text).toBe('One sec.');
  });

  it('throws the daily-limit error on 429', async () => {
    const { service, expoFetch } = setup();
    expoFetch.mockResolvedValueOnce({ ok: false, status: 429, body: null });

    await expect(service.streamTurn(baseRequest)).rejects.toMatchObject({ statusCode: 429 });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('falls back to one non-streaming proxy request with the same payload on a 500', async () => {
    const { service, expoFetch } = setup();
    expoFetch.mockResolvedValueOnce({ ok: false, status: 500, body: null });
    const callPart = { functionCall: { name: 'ask_choice', args: { question: 'q', options: ['a', 'b'] } } };
    mockInvoke.mockResolvedValueOnce({
      data: { candidates: [{ content: { role: 'model', parts: [{ text: 'Quick question.' }, callPart] }, finishReason: 'STOP' }] },
      error: null,
    });
    const onText = jest.fn();

    const turn = await service.streamTurn({ ...baseRequest, onText });

    expect(mockInvoke).toHaveBeenCalledTimes(1);
    const [path, { body }] = mockInvoke.mock.calls[0];
    expect(path).toBe('gemini-chat?purpose=chat');
    expect(body).toEqual(expect.objectContaining({
      contents: baseRequest.contents,
      tools: baseRequest.tools,
      systemInstruction: { parts: [{ text: 'You are Gem.' }] },
    }));
    expect(body.stream).toBeUndefined();
    expect(onText).toHaveBeenCalledTimes(1);
    expect(onText).toHaveBeenCalledWith('Quick question.', 'Quick question.');
    expect(turn.functionCalls).toEqual([{ name: 'ask_choice', args: { question: 'q', options: ['a', 'b'] } }]);
    expect(turn.parts).toEqual([{ text: 'Quick question.' }, callPart]);
  });

  it('resolves aborted with the partial text when the signal aborts mid-stream', async () => {
    const { service, expoFetch } = setup();
    const controller = new AbortController();
    expoFetch.mockResolvedValueOnce(streamingResponse(
      [sse({ content: { role: 'model', parts: [{ text: 'Partial' }] } })],
      { end: false, onRead: (i) => { if (i === 1) controller.abort(); } },
    ));

    const turn = await service.streamTurn({ ...baseRequest, signal: controller.signal });

    expect(turn.aborted).toBe(true);
    expect(turn.text).toBe('Partial');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('resolves aborted without any request when the signal is already aborted', async () => {
    const { service, expoFetch } = setup();
    const controller = new AbortController();
    controller.abort();

    const turn = await service.streamTurn({ ...baseRequest, signal: controller.signal });

    expect(turn).toEqual(expect.objectContaining({ aborted: true, text: '', parts: [] }));
    expect(expoFetch).not.toHaveBeenCalled();
  });

  it('sends systemInstruction, tools and a no-thinking config with the purpose label', async () => {
    const { service, expoFetch } = setup();
    expoFetch.mockResolvedValueOnce(streamingResponse([sse({ content: { parts: [{ text: 'ok' }] } })]));

    await service.streamTurn({ ...baseRequest, config: { temperature: 0.4 } });

    const [url, init] = expoFetch.mock.calls[0];
    expect(url).toBe('https://example.test/functions/v1/gemini-chat?purpose=chat');
    const body = JSON.parse(init.body);
    expect(body).toEqual(expect.objectContaining({
      model: 'gemini-2.5-flash',
      stream: true,
      contents: baseRequest.contents,
      tools: baseRequest.tools,
      systemInstruction: { parts: [{ text: 'You are Gem.' }] },
    }));
    expect(body.config).toEqual({ thinkingConfig: { thinkingBudget: 0 }, temperature: 0.4 });
    expect(init.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer t', apikey: 'anon' }));
  });

  it('forces no thinking even when the caller config asks for it, unless allowThinking is set', async () => {
    const { service, expoFetch } = setup();
    expoFetch
      .mockResolvedValueOnce(streamingResponse([sse({ content: { parts: [{ text: 'a' }] } })]))
      .mockResolvedValueOnce(streamingResponse([sse({ content: { parts: [{ text: 'b' }] } })]));

    await service.streamTurn({ ...baseRequest, config: { thinkingConfig: { thinkingBudget: 512 } } });
    await service.streamTurn({ ...baseRequest, config: { thinkingConfig: { thinkingBudget: 512 } }, allowThinking: true });

    expect(JSON.parse(expoFetch.mock.calls[0][1].body).config).toEqual({ thinkingConfig: { thinkingBudget: 0 } });
    expect(JSON.parse(expoFetch.mock.calls[1][1].body).config).toEqual({ thinkingConfig: { thinkingBudget: 512 } });
  });

  it('throws a distinguishable error for the tool-round limit', async () => {
    const { service, expoFetch } = setup();
    expoFetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      body: {},
      text: () => Promise.resolve(JSON.stringify({ success: false, code: 'CHAT_LIMIT_EXCEEDED', error: 'tool_round_limit' })),
    });

    await expect(service.streamTurn(baseRequest)).rejects.toMatchObject({ statusCode: 429, code: 'TOOL_ROUND_LIMIT' });
  });

  it('keeps the daily-limit error for an ordinary 429', async () => {
    const { service, expoFetch } = setup();
    expoFetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      body: {},
      text: () => Promise.resolve(JSON.stringify({ code: 'CHAT_LIMIT_EXCEEDED', error: 'Daily chat limit reached.' })),
    });

    const error = await service.streamTurn(baseRequest).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 429 });
    expect((error as { code?: string }).code).not.toBe('TOOL_ROUND_LIMIT');
  });

  it('throws without a second billed request when the proxy reports UPSTREAM_ERROR', async () => {
    const { service, expoFetch } = setup();
    expoFetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      body: {},
      text: () => Promise.resolve(JSON.stringify({ success: false, code: 'UPSTREAM_ERROR', error: 'Gemini returned HTTP 400' })),
    });

    await expect(service.streamTurn(baseRequest)).rejects.toMatchObject({ statusCode: 502, code: 'UPSTREAM_ERROR' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('cancels a non-OK response body before falling back', async () => {
    const { service, expoFetch } = setup();
    const cancel = jest.fn(() => Promise.resolve());
    expoFetch.mockResolvedValueOnce({ ok: false, status: 500, body: { cancel } });
    mockInvoke.mockResolvedValueOnce({
      data: { candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }] },
      error: null,
    });

    await service.streamTurn(baseRequest);

    expect(cancel).toHaveBeenCalled();
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('does not start reading when the signal aborts while the response is arriving', async () => {
    const { service, expoFetch } = setup();
    const controller = new AbortController();
    const getReader = jest.fn();
    expoFetch.mockImplementationOnce(async () => {
      controller.abort();
      return { ok: true, status: 200, body: { getReader, cancel: jest.fn(() => Promise.resolve()) } };
    });

    const turn = await service.streamTurn({ ...baseRequest, signal: controller.signal });

    expect(turn.aborted).toBe(true);
    expect(getReader).not.toHaveBeenCalled();
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});


describe('GeminiService structured output with images', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env.EXPO_PUBLIC_GEMINI_RETRY_DELAY_MS = '0';
    mockInvoke.mockReset();
  });

  it('sends text and inline image parts in order, with the purpose and config', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: { candidates: [{ content: { parts: [{ text: '{"choice":"A"}' }] }, finishReason: 'STOP' }] },
      error: null,
    });
    const { GeminiService } = require('../GeminiService');
    const out = await new GeminiService('planner-vision').generateStructuredWithParts(
      [{ text: 'Pick one.' }, { text: 'Image 1: the tee' }, { inlineData: { data: 'AAA', mimeType: 'image/jpeg' } }],
      { type: 'object' },
      'You are a stylist.',
      500,
      { thinkingConfig: { thinkingBudget: 0 } },
    );
    expect(out).toEqual({ choice: 'A' });
    const [path, { body }] = mockInvoke.mock.calls[0];
    expect(path).toBe('gemini-chat?purpose=planner-vision');
    expect(body.model).toBe('gemini-2.5-flash');
    expect(body.contents[body.contents.length - 1].parts).toEqual([
      { text: 'Pick one.' },
      { text: 'Image 1: the tee' },
      { inlineData: { data: 'AAA', mimeType: 'image/jpeg' } },
    ]);
    expect(body.config).toEqual(
      expect.objectContaining({ thinkingConfig: { thinkingBudget: 0 }, maxOutputTokens: 500, responseMimeType: 'application/json' }),
    );
  });
});
