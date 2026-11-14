// Pure request shaping for the gemini-chat proxy. No Deno or network APIs here,
// so the same file is exercised by `deno test` and by jest.
//
// Field names follow the Gemini GenerateContentRequest JSON (camelCase):
// contents, generationConfig, systemInstruction, tools, toolConfig.
// See src/features/chat/agent/README.md for the confirmed wire format.

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Accepts only `{ parts: [{ text: string }, ...] }`; anything else is dropped. */
function sanitizeSystemInstruction(value: unknown): Json | undefined {
  if (!isObject(value) || !Array.isArray(value.parts) || value.parts.length === 0) return undefined;
  const textOnly = value.parts.every(
    (part) => isObject(part) && typeof part.text === 'string' && Object.keys(part).length === 1,
  );
  return textOnly ? { parts: value.parts } : undefined;
}

/** Keeps only function tools: entries whose `functionDeclarations` is an array. */
function sanitizeTools(value: unknown): Json[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tools = value.filter(
    (tool): tool is Json => isObject(tool) && Array.isArray(tool.functionDeclarations),
  ).map((tool) => ({ functionDeclarations: tool.functionDeclarations }));
  return tools.length > 0 ? tools : undefined;
}

/**
 * Builds the upstream Gemini body from the client request. Only known keys are
 * forwarded; `contents` (including model parts with thought signatures) passes
 * through untouched.
 */
export function buildGeminiPayload(body: Json): Json {
  const payload: Json = { contents: body.contents };
  if (isObject(body.config)) payload.generationConfig = body.config;
  const systemInstruction = sanitizeSystemInstruction(body.systemInstruction);
  if (systemInstruction) payload.systemInstruction = systemInstruction;
  const tools = sanitizeTools(body.tools);
  if (tools) payload.tools = tools;
  if (tools && isObject(body.toolConfig)) payload.toolConfig = body.toolConfig;
  return payload;
}

/** True when the request answers a model function call rather than a typed message. */
export function isToolContinuation(body: Json): boolean {
  const contents = body.contents;
  if (!Array.isArray(contents) || contents.length === 0) return false;
  const last = contents[contents.length - 1];
  if (!isObject(last) || !Array.isArray(last.parts)) return false;
  return last.parts.some((part) => isObject(part) && isObject(part.functionResponse));
}
