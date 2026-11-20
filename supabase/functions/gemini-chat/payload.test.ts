// Runs under both `deno test supabase/functions/gemini-chat/` and jest.
// No runtime-specific imports, so the jest suite can collect it too.
import { buildGeminiPayload, isToolContinuation, meteringKind, sanitizeGenerationConfig } from './payload.ts';
import { assertEquals, test } from './testRuntime.ts';

const userText = { role: 'user', parts: [{ text: 'what should I wear?' }] };
const modelCall = {
  role: 'model',
  parts: [{ functionCall: { name: 'build_outfit', args: { occasion: 'dinner' } }, thoughtSignature: 'sig' }],
};
const toolReply = {
  role: 'user',
  parts: [{ functionResponse: { name: 'build_outfit', response: { options: [] } } }],
};

test('isToolContinuation: true when the last turn carries a functionResponse part', () => {
  assertEquals(isToolContinuation({ contents: [userText, modelCall, toolReply] }), true);
});

test('isToolContinuation: false for a typed user turn', () => {
  assertEquals(isToolContinuation({ contents: [userText] }), false);
});

test('isToolContinuation: false for empty or missing contents', () => {
  assertEquals(isToolContinuation({ contents: [] }), false);
  assertEquals(isToolContinuation({}), false);
});

test('buildGeminiPayload passes all five keys through under the Gemini names', () => {
  const body = {
    contents: [userText],
    config: { thinkingConfig: { thinkingBudget: 0 } },
    systemInstruction: { parts: [{ text: 'You are Gem.' }] },
    tools: [{ functionDeclarations: [{ name: 'ask_choice', description: 'd', parameters: { type: 'object' } }] }],
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
  };
  assertEquals(buildGeminiPayload(body), {
    contents: [userText],
    generationConfig: { thinkingConfig: { thinkingBudget: 0 } },
    systemInstruction: { parts: [{ text: 'You are Gem.' }] },
    tools: [{ functionDeclarations: [{ name: 'ask_choice', description: 'd', parameters: { type: 'object' } }] }],
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
  });
});

test('buildGeminiPayload keeps supported tools (functionDeclarations and googleSearch) and drops invalid entries', () => {
  const payload = buildGeminiPayload({
    contents: [userText],
    tools: [
      { googleSearch: {} },
      { functionDeclarations: [{ name: 'x' }] },
      { functionDeclarations: 'nope' },
      { codeExecution: {} },
    ],
  });
  assertEquals(payload.tools, [{ googleSearch: {} }, { functionDeclarations: [{ name: 'x' }] }]);
});

test('buildGeminiPayload supports standalone googleSearch tool', () => {
  const payload = buildGeminiPayload({
    contents: [userText],
    tools: [{ googleSearch: {} }],
  });
  assertEquals(payload.tools, [{ googleSearch: {} }]);
});

test('buildGeminiPayload normalizes google_search to googleSearch', () => {
  const payload = buildGeminiPayload({
    contents: [userText],
    tools: [{ google_search: {} }],
  });
  assertEquals(payload.tools, [{ googleSearch: {} }]);
});

test('buildGeminiPayload omits tools entirely when no entry is valid', () => {
  const payload = buildGeminiPayload({ contents: [userText], tools: [{ codeExecution: {} }] });
  assertEquals('tools' in payload, false);
});

test('buildGeminiPayload drops a string systemInstruction', () => {
  const payload = buildGeminiPayload({ contents: [userText], systemInstruction: 'You are Gem.' });
  assertEquals('systemInstruction' in payload, false);
});

test('buildGeminiPayload drops a systemInstruction whose parts are not all text', () => {
  const payload = buildGeminiPayload({
    contents: [userText],
    systemInstruction: { parts: [{ text: 'ok' }, { inlineData: { data: 'x' } }] },
  });
  assertEquals('systemInstruction' in payload, false);
});

test('buildGeminiPayload with only contents yields only contents', () => {
  assertEquals(buildGeminiPayload({ contents: [userText] }), { contents: [userText] });
});

test('buildGeminiPayload never forwards unknown top-level keys', () => {
  const payload = buildGeminiPayload({
    contents: [userText],
    model: 'gemini-2.5-flash',
    stream: true,
    safetySettings: [],
    cachedContent: 'cachedContents/x',
  });
  assertEquals(Object.keys(payload), ['contents']);
});

test('buildGeminiPayload keeps model parts verbatim, including thought signatures', () => {
  const payload = buildGeminiPayload({ contents: [userText, modelCall, toolReply] });
  assertEquals(payload.contents, [userText, modelCall, toolReply]);
});

const validTools = [{ functionDeclarations: [{ name: 'build_outfit' }] }];

test('meteringKind: a functionResponse turn with valid tools on a chat model is a tool round', () => {
  for (const model of ['gemini-2.5-flash', 'gemini-2.5-flash-lite']) {
    assertEquals(meteringKind({ contents: [userText, modelCall, toolReply], tools: validTools }, model), 'tool_round');
  }
});

test('meteringKind: a functionResponse turn without valid tools is a message', () => {
  assertEquals(meteringKind({ contents: [userText, modelCall, toolReply] }, 'gemini-2.5-flash'), 'message');
  assertEquals(meteringKind({ contents: [userText, modelCall, toolReply], tools: [{ googleSearch: {} }] }, 'gemini-2.5-flash'), 'message');
});

test('meteringKind: the image model is always metered as a message', () => {
  assertEquals(
    meteringKind({ contents: [userText, modelCall, toolReply], tools: validTools }, 'gemini-3-pro-image-preview'),
    'message',
  );
});

test('meteringKind: a typed turn is a message', () => {
  assertEquals(meteringKind({ contents: [userText], tools: validTools }, 'gemini-2.5-flash'), 'message');
});

test('sanitizeGenerationConfig keeps allowed keys and drops the rest', () => {
  const schema = { type: 'object', properties: { days: { type: 'array' } } };
  assertEquals(sanitizeGenerationConfig({
    temperature: 0.2,
    topP: 0.95,
    topK: 40,
    maxOutputTokens: 4000,
    responseMimeType: 'application/json',
    responseSchema: schema,
    stopSequences: ['END'],
    thinkingConfig: { thinkingBudget: 1024, includeThoughts: true },
    responseModalities: ['IMAGE'],
    mediaResolution: 'HIGH',
    seed: 7,
  }), {
    temperature: 0.2,
    topP: 0.95,
    topK: 40,
    maxOutputTokens: 4000,
    responseMimeType: 'application/json',
    responseSchema: schema,
    stopSequences: ['END'],
    thinkingConfig: { thinkingBudget: 1024 },
  });
});

test('sanitizeGenerationConfig clamps output tokens, thinking budget and candidate count', () => {
  assertEquals(sanitizeGenerationConfig({
    maxOutputTokens: 64000,
    thinkingConfig: { thinkingBudget: 24576 },
    candidateCount: 8,
  }), {
    maxOutputTokens: 8192,
    thinkingConfig: { thinkingBudget: 2048 },
    candidateCount: 1,
  });
  assertEquals(sanitizeGenerationConfig({ thinkingConfig: { thinkingBudget: -1 } }), { thinkingConfig: { thinkingBudget: 0 } });
});

test('sanitizeGenerationConfig drops wrongly typed values and returns undefined when nothing is left', () => {
  assertEquals(sanitizeGenerationConfig({ temperature: 'hot', maxOutputTokens: 'lots', thinkingConfig: 'none' }), undefined);
  assertEquals(sanitizeGenerationConfig('config'), undefined);
});

test('buildGeminiPayload sends the sanitized generationConfig', () => {
  const payload = buildGeminiPayload({ contents: [userText], config: { maxOutputTokens: 99999, safetySettings: [] } });
  assertEquals(payload.generationConfig, { maxOutputTokens: 8192 });
});
