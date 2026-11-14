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

Typed user messages count against `CHAT_DAILY_MESSAGE_LIMIT` (default 300) via
`increment_chat_usage`. Tool-continuation requests (last `contents` entry has a
`functionResponse` part) go through `increment_chat_tool_round` with ratio
`CHAT_TOOL_ROUND_RATIO` (default 3) and receive `429 { error: 'tool_round_limit' }` once
today's rounds reach ratio x messages.
