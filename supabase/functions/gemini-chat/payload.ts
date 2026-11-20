// Pure request shaping for the gemini-chat proxy. No Deno or network APIs here,
// so the same file is exercised by `deno test` and by jest.
//
// Field names follow the Gemini GenerateContentRequest JSON (camelCase):
// contents, generationConfig, systemInstruction, tools, toolConfig.
// See src/features/chat/agent/README.md for the confirmed wire format.

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Text chat models whose tool-continuation requests use the tool-round counter. */
export const CHAT_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);

export const MAX_OUTPUT_TOKENS = 8192;
export const MAX_THINKING_BUDGET = 2048;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Server-side allowlist for generationConfig. Unknown keys are dropped;
 * maxOutputTokens <= 8192, thinkingBudget in [0, 2048], candidateCount forced to 1.
 */
export function sanitizeGenerationConfig(value: unknown): Json | undefined {
  if (!isObject(value)) return undefined;
  const config: Json = {};
  if (isNumber(value.temperature)) config.temperature = value.temperature;
  if (isNumber(value.topP)) config.topP = value.topP;
  if (isNumber(value.topK)) config.topK = value.topK;
  if (isNumber(value.maxOutputTokens)) {
    config.maxOutputTokens = clamp(Math.floor(value.maxOutputTokens), 1, MAX_OUTPUT_TOKENS);
  }
  if (typeof value.responseMimeType === 'string') config.responseMimeType = value.responseMimeType;
  if (isObject(value.responseSchema)) config.responseSchema = value.responseSchema;
  if (Array.isArray(value.stopSequences) && value.stopSequences.every((s) => typeof s === 'string')) {
    config.stopSequences = value.stopSequences;
  }
  if (isObject(value.thinkingConfig) && isNumber(value.thinkingConfig.thinkingBudget)) {
    config.thinkingConfig = {
      thinkingBudget: clamp(Math.floor(value.thinkingConfig.thinkingBudget), 0, MAX_THINKING_BUDGET),
    };
  }
  if (value.candidateCount !== undefined) config.candidateCount = 1;
  return Object.keys(config).length > 0 ? config : undefined;
}

/** Accepts only `{ parts: [{ text: string }, ...] }`; anything else is dropped. */
function sanitizeSystemInstruction(value: unknown): Json | undefined {
  if (!isObject(value) || !Array.isArray(value.parts) || value.parts.length === 0) return undefined;
  const textOnly = value.parts.every(
    (part) => isObject(part) && typeof part.text === 'string' && Object.keys(part).length === 1,
  );
  return textOnly ? { parts: value.parts } : undefined;
}

/**
 * Keeps supported tools: function tools (entries with `functionDeclarations` array)
 * and native search grounding (`googleSearch` or `google_search` object).
 */
export function sanitizeTools(value: unknown): Json[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tools: Json[] = [];
  for (const tool of value) {
    if (!isObject(tool)) continue;
    if (Array.isArray(tool.functionDeclarations)) {
      tools.push({ functionDeclarations: tool.functionDeclarations });
    } else if (isObject(tool.googleSearch) || isObject(tool.google_search)) {
      tools.push({ googleSearch: {} });
    }
  }
  return tools.length > 0 ? tools : undefined;
}

/** True when the tools array contains at least one function tool declaration. */
export function hasFunctionTools(tools: unknown): boolean {
  if (!Array.isArray(tools)) return false;
  return tools.some((t) => isObject(t) && Array.isArray(t.functionDeclarations) && t.functionDeclarations.length > 0);
}

/**
 * Builds the upstream Gemini body from the client request. Only known keys are
 * forwarded; `contents` (including model parts with thought signatures) passes
 * through untouched.
 */
export function buildGeminiPayload(body: Json): Json {
  const payload: Json = { contents: body.contents };
  const generationConfig = sanitizeGenerationConfig(body.config);
  if (generationConfig) payload.generationConfig = generationConfig;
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

/**
 * Which daily counter a request uses. Only a chat-model request that answers a
 * function call and still declares valid tools is a tool round; everything else
 * (including the image model) counts as a typed message.
 */
export function meteringKind(body: Json, model: string): 'tool_round' | 'message' {
  if (!CHAT_MODELS.has(model)) return 'message';
  if (!hasFunctionTools(body.tools)) return 'message';
  return isToolContinuation(body) ? 'tool_round' : 'message';
}
