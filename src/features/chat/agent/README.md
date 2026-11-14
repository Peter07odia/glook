# Gem chat agent (Phase 4)

## Confirmed Gemini wire format (checked 2026-11-13)

Endpoint family: `generateContent` / `streamGenerateContent?alt=sse` (v1beta). The newer
Interactions API (`/v1beta/interactions`, `type: "function"` tools, `function_result` steps)
is a different surface and is NOT what the `gemini-chat` proxy calls.

Request body (`GenerateContentRequest`, camelCase JSON):
- `contents[]`: `Content` = `{ role: 'user' | 'model', parts: Part[] }`.
- `systemInstruction`: a `Content` object, text only: `{ parts: [{ text }] }`. The REST
  guide's curl uses the snake_case alias `system_instruction`; the API reference field is
  `systemInstruction`. We send camelCase.
- `tools[]`: `Tool` objects; function tools are `{ functionDeclarations: [{ name, description, parameters }] }`.
- `toolConfig`: `{ functionCallingConfig: { mode: 'AUTO' | 'ANY' | 'NONE' | 'VALIDATED', allowedFunctionNames? } }`.
  `AUTO` is the default when only function declarations are given.
- `generationConfig`: includes `thinkingConfig: { thinkingBudget }`.

Model output:
- A function call is a part `{ functionCall: { id?, name, args }, thoughtSignature? }`.
  `id` is optional; when present the `functionResponse` must echo it.
- Text and function calls can share one response's `parts`.
- Parallel calls: several `functionCall` parts in one response; only the first carries a
  `thoughtSignature`; parts must be returned in the order received.

Returning results:
- Next request appends the model turn exactly as received, then
  `{ role: 'user', parts: [{ functionResponse: { name, id?, response: {...} } }] }`.
- `thoughtSignature` is a sibling of `functionCall` on the Part (base64 string). Within the
  current turn (since the last user text message) the first `functionCall` part of every model
  step must keep its signature or the request fails with 400. We therefore append model
  `parts` verbatim, including fields this code does not read.

Streaming (`streamGenerateContent?alt=sse`):
- Each SSE `data:` frame is a full `GenerateContentResponse` JSON object
  (`candidates[0].content.parts`, `candidates[0].finishReason`). Text arrives as
  incremental text parts across frames. The partial-argument (`arguments_delta`) streaming
  described in the docs belongs to the Interactions API; for `streamGenerateContent` we treat
  each `functionCall` part as complete within its frame. Frames themselves can still be split
  across network chunks, which the SSE accumulator buffers.
- We keep every part from every frame in order and never merge them, so a signature delivered
  on its own (possibly empty-text) part is preserved.

Sources:
- https://ai.google.dev/api/generate-content (Part.thoughtSignature, FunctionCall id/name/args)
- https://ai.google.dev/api/batch-api (GenerateContentRequest fields incl. systemInstruction, tools, toolConfig)
- https://ai.google.dev/gemini-api/docs/generate-content/function-calling (functionResponse shape, calling modes)
- https://ai.google.dev/gemini-api/docs/migrate-to-interactions (generateContent `tools.functionDeclarations` request and `functionCall` response)
- https://ai.google.dev/gemini-api/docs/generate-content/thought-signatures (signature rules, parallel calls)
- https://ai.google.dev/gemini-api/docs/generate-content/gemini-3 (multi-step signature accumulation)
- https://ai.google.dev/gemini-api/docs/generate-content/text-generation (system_instruction curl, streamGenerateContent alt=sse)
- https://ai.google.dev/gemini-api/docs/generate-content/whats-new-gemini-3.5 (functionResponse echoes call id and name)

## Usage metering

- Typed messages: `increment_chat_usage_capped(user, day, CHAT_DAILY_MESSAGE_LIMIT)` counts only
  while `message_count < limit` (default 300), so rejected requests cannot inflate the count.
  The old `increment_chat_usage(uuid, date)` is left in place for the deployed function.
- Tool rounds: a request is a tool round only when the model is `gemini-2.5-flash` or
  `gemini-2.5-flash-lite`, it carries valid function tools, and its last `contents` entry has a
  `functionResponse` part. Everything else, the image model included, counts as a message.
  `increment_chat_tool_round(user, day, ratio, limit)` allows
  `tool_round_count < ratio * greatest(1, least(message_count, limit))`, so a day with no row
  allows `ratio * 1`. `CHAT_TOOL_ROUND_RATIO` falls back to 3 when missing or invalid. At the cap
  the proxy returns `429 { error: 'tool_round_limit' }`, which `streamTurn` raises with code
  `TOOL_ROUND_LIMIT`.
- Worst case per user per day: `limit` messages and `ratio * limit` tool rounds (300 and 900).
  The rules are mirrored in `supabase/functions/gemini-chat/metering.ts`.
- `generationConfig` is allowlisted server-side (`sanitizeGenerationConfig`):
  `maxOutputTokens <= 8192`, `thinkingBudget` clamped to 0-2048, `candidateCount` forced to 1.
- Deploy order (Task 12): apply the migration before deploying the function.
