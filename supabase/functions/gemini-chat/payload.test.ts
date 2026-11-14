// Runs under both `deno test supabase/functions/gemini-chat/` and jest.
// No runtime-specific imports, so the jest suite can collect it too.
import { buildGeminiPayload, isToolContinuation } from './payload.ts';

type TestFn = () => void | Promise<void>;
const runtime = globalThis as unknown as {
  Deno?: { test: (name: string, fn: TestFn) => void };
  it?: (name: string, fn: TestFn) => void;
};
const test = (name: string, fn: TestFn) =>
  runtime.Deno ? runtime.Deno.test(name, fn) : runtime.it!(name, fn);

function assertEquals(actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`Expected ${e}\n     got ${a}`);
}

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

test('buildGeminiPayload drops tools entries without a functionDeclarations array', () => {
  const payload = buildGeminiPayload({
    contents: [userText],
    tools: [{ googleSearch: {} }, { functionDeclarations: [{ name: 'x' }] }, { functionDeclarations: 'nope' }],
  });
  assertEquals(payload.tools, [{ functionDeclarations: [{ name: 'x' }] }]);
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
