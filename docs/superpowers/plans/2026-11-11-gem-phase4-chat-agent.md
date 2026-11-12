# Gem Phase 4: Chat on Tool Calling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gem chat is driven by the model through tools, streams every reply, can be stopped, and remembers what it showed, behind a flag with the current path as fallback.

**Architecture:** The `gemini-chat` Edge Function forwards a real system instruction and tool declarations. A client-side agent loop (`src/features/chat/agent/`) streams a model turn, executes any tool calls against existing services and the Phase 3 engine, and feeds results back, for at most 4 rounds. Tools that render a card end the turn. Each assistant message stores a `modelContext` string so later turns know what the user saw.

**Tech Stack:** TypeScript, React Native, `expo/fetch` streaming, Supabase Edge Functions (Deno), Gemini function calling, Jest.

**Spec:** `docs/superpowers/specs/2026-11-11-reliable-gem-design.md` (section "Chat architecture")

**Depends on:** Phase 2 (`resolveStylistAttributes`), Phase 3 (`toEngineItems`, `generateCandidates`, `violatedRules`, `finishOutfit`, `buildStylistPrefs`).

## Global Constraints

- Tests: `CI=true npx jest <path> --runInBand --forceExit`. Edge Function helper tests: `deno test supabase/functions/gemini-chat/`.
- Branch: `feat/gem-phase4-chat-agent`. Stage only files named in a task.
- Before writing Task 1 or Task 3 code, read the current Gemini API documentation for `systemInstruction`, `tools.functionDeclarations`, `functionCall` and `functionResponse` parts, and streaming of function calls (use the Context7 docs tool for `@google/genai` / Gemini API). Record the confirmed field names at the top of `src/features/chat/agent/README.md`. Do not code the wire format from memory.
- Within a turn, model `parts` are appended to `contents` exactly as received, including any fields this code does not understand (for example thought signatures).
- Flag: `EXPO_PUBLIC_GEM_AGENT_V2`. Off unless set to `'true'` until Task 12 passes. The existing `sendChatMessage` path is untouched when the flag is off.
- All model calls go through the `gemini-chat` proxy. Chat turns use `thinkingConfig: { thinkingBudget: 0 }`.
- Maximum 4 model rounds per user turn. Maximum 25 items in any tool response.
- Deploying the Edge Function and running live evaluations each need the user's go-ahead.
- No pet names, no emojis, fashion scope only (carried over from the current prompt).

## Review Focus

- The user taps stop mid-stream: the partial text stays visible, no tool executes afterwards, and the next message can be sent immediately.
- The model calls a tool with an item id that does not exist: the tool returns an error object to the model, nothing renders, the loop continues.
- The model loops on tools: after round 4 the turn ends with whatever text exists plus `I couldn't finish that. Try rephrasing?` if there is none.
- A streamed function call split across SSE frames, or text and a function call in the same response: both are captured.
- A session restored from the database with messages saved before this phase (no `modelContext`): history falls back to the message text and does not throw.

---

### Task 1: Edge Function forwards system instruction and tools

**Files:**
- Create: `supabase/functions/gemini-chat/payload.ts`
- Create: `supabase/functions/gemini-chat/payload.test.ts`
- Modify: `supabase/functions/gemini-chat/index.ts`
- Create: `supabase/migrations/20261113120000_chat_usage_tool_rounds.sql`

**Interfaces:**
- Produces: `buildGeminiPayload(body: Record<string, unknown>): Record<string, unknown>` returning `{ contents, generationConfig?, systemInstruction?, tools?, toolConfig? }`. `systemInstruction` is accepted only as `{ parts: [{ text: string }] }`; `tools` only as an array whose every entry has a `functionDeclarations` array; anything else is dropped. `isToolContinuation(body): boolean` is true when the last entry of `contents` has a `functionResponse` part.
  - Usage metering: migration `supabase/migrations/20261113120000_chat_usage_tool_rounds.sql` adds `tool_round_count integer not null default 0` to `chat_usage_daily` and a service-role-only function `increment_chat_tool_round(p_user_id uuid, p_day date, p_max_ratio integer) returns integer` that increments only while `tool_round_count < p_max_ratio * message_count` and returns -1 otherwise. Typed messages keep using `increment_chat_usage` and `CHAT_DAILY_MESSAGE_LIMIT` (default stays 300). Continuations call the new function with ratio 3 (`CHAT_TOOL_ROUND_RATIO`) and get a 429 with `error: 'tool_round_limit'` when it returns -1.

- [ ] **Step 1: Confirm the wire format** per Global Constraints and write the README note.
- [ ] **Step 2: Write the failing Deno tests.** `isToolContinuation` is true for contents ending in a `functionResponse` part and false for a user text turn or an empty array. A body with all five keys passes them through under the confirmed names; a `tools` entry without `functionDeclarations` is dropped; a string `systemInstruction` is dropped; a body with only `contents` yields only `contents`; unknown top-level keys never reach the payload.
- [ ] **Step 3: Run and confirm failure.** `deno test supabase/functions/gemini-chat/`
- [ ] **Step 4: Implement** `buildGeminiPayload`, use it in `index.ts` for both streaming and non-streaming branches, route metering through `isToolContinuation`, and write the migration. Applying the migration needs the user's go-ahead.
- [ ] **Step 5: Run and confirm pass.**
- [ ] **Step 6: Commit.** Deployment happens in Task 12 after the user confirms.

### Task 2: Stream events with function calls

**Files:**
- Modify: `src/services/ai/base/sseParser.ts`
- Test: extend the existing sseParser test file under `src/services/ai/base/__tests__/`

**Interfaces:**
- Produces:

```ts
export interface GeminiStreamEvent { parts: Array<Record<string, unknown>>; finishReason?: string }
export function createSseEventAccumulator(): { push(chunk: string): GeminiStreamEvent[] };
// createSseAccumulator() keeps its signature and is reimplemented on top of the new one.
```

- [ ] **Step 1: Write the failing tests.** A frame with a text part yields one event with that part; a frame with a `functionCall` part yields it with `name` and `args` intact; a frame split mid-JSON across two `push` calls yields one event after the second; a frame containing text and a function call yields both parts in order; unknown part fields are preserved; the existing `createSseAccumulator` tests still pass.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 3: `GeminiService.streamTurn`

**Files:**
- Modify: `src/services/ai/base/GeminiService.ts`
- Test: extend `src/services/ai/base/__tests__/GeminiService.test.ts`

**Interfaces:**
- Produces:

```ts
export interface ModelTurn {
  parts: Array<Record<string, unknown>>;                     // verbatim, in order
  text: string;                                              // concatenated text parts
  functionCalls: Array<{ name: string; args: Record<string, unknown> }>;
  finishReason?: string;
  aborted: boolean;
}
export interface StreamTurnRequest {
  systemInstruction: string;
  contents: Content[];
  tools?: Array<{ functionDeclarations: unknown[] }>;
  config?: GenerateContentConfig;
  signal?: AbortSignal;
  onText?: (delta: string, accumulated: string) => void;
}
streamTurn(request: StreamTurnRequest): Promise<ModelTurn>;
```

Streams through the proxy with `stream: true`; on a non-OK status other than 429, or a missing body, falls back to one non-streaming `callProxy`-style request with the same payload and emits the full text through `onText` once. A 429 throws the existing daily-limit `GeminiServiceError`. When `signal` aborts, it stops reading and resolves with `aborted: true` and whatever was received.

- [ ] **Step 1: Write the failing tests** with a mocked `expo/fetch`: text deltas reach `onText` and `text`; a function call appears in `functionCalls` and in `parts`; a 429 throws with `statusCode 429`; a 500 triggers the non-streaming fallback; an abort mid-stream resolves `aborted: true` with partial text; the request body contains `systemInstruction`, `tools`, and `config.thinkingConfig`.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.** Extract the header and URL construction shared with `streamViaProxy` into a private helper rather than copying it.
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 4: Tool contract and UI blocks

**Files:**
- Create: `src/features/chat/agent/types.ts`
- Test: none (types; compiled by Task 5)

**Interfaces:**
- Produces:

```ts
export type UiBlock =
  | { kind: 'outfit'; outfit: PlannedOutfit; followUps?: string[] }
  | { kind: 'products'; query: string; results: SearchResult[]; followUps?: string[] }
  | { kind: 'choice'; question: string; options: string[] }
  | { kind: 'week_plan_intake' };
export interface ToolContext {
  userId: string;
  userGender: 'male' | 'female' | null;
  wardrobe: SavedWardrobeItem[];                  // gender-filtered, loaded once per turn
  prefs: StylistPrefs;
  today: string;                                  // YYYY-MM-DD
  plannerDays: Record<string, PlannedDay>;
  searchProducts: (query: string, opts: { limit: number }) => Promise<SearchResult[]>;
  getForecast: (date: string) => Promise<{ tempHighF: number; tempLowF: number; chanceOfRain: number; condition: string } | null>;
}
export interface ToolResult { response: Record<string, unknown>; ui?: UiBlock; endsTurn?: boolean }
export interface GemTool {
  name: string;
  declaration: { name: string; description: string; parameters: Record<string, unknown> };
  statusLabel: (args: Record<string, unknown>) => string;   // shown while running
  execute: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>;
}
```

- [ ] **Step 1: Create the file.**
- [ ] **Step 2: Commit.**

### Task 5: The tools

**Files:**
- Create: `src/features/chat/agent/tools/searchWardrobe.ts`, `buildOutfit.ts`, `presentOutfit.ts`, `searchProducts.ts`, `askChoice.ts`, `getWeather.ts`, `getPlanner.ts`, `startWeekPlan.ts`, `index.ts`
- Create: `src/features/stylist/occasionBand.ts`
- Test: `src/features/chat/agent/__tests__/tools.test.ts`, `src/features/stylist/__tests__/occasionBand.test.ts`

**Interfaces:**
- Produces: `GEM_TOOLS: GemTool[]`, `getTool(name: string): GemTool | undefined`, and `occasionToRequirement(input: { occasion: string; date: string; forecast: ...|null; dressiness?: [number, number]; modest?: boolean; look?: string }): DayRequirement`.

| Tool | Arguments | Response to model | UI / ends turn | Status label |
|---|---|---|---|---|
| `search_wardrobe` | `category?` (7 categories), `colorFamily?`, `dressinessMin?`, `dressinessMax?` (1-5), `query?`, `limit?` (default 12, max 25) | `{ total, items: [{ id, name, category, color, dressiness, warmth, styles }] }` with dressiness and warmth as Phase 2 labels | none | `Checking your wardrobe` |
| `build_outfit` | `occasion` (required), `date?`, `dressinessMin?`, `dressinessMax?`, `look?`, `mustIncludeItemIds?`, `avoidItemIds?` | `{ requirement: label, options: [{ items: [{ id, name, category }], why: notes }], gaps: [reason] }`, up to 3 options | none | `Putting a look together` |
| `present_outfit` | `title`, `itemIds` (required), `suggestions?` `[{ description, category }]`, `rationale`, `followUps?` (max 3) | `{ shown: true }` or `{ error }` | `outfit`, ends turn on success | `Styling your outfit` |
| `search_products` | `query` (required), `maxPriceUsd?`, `followUps?` | `{ products: [{ id, title, brand, price }] }` (first 8) | `products`, ends turn when results exist | `Searching for {query}` |
| `ask_choice` | `question`, `options` (2-5 strings) | `{ shown: true }` | `choice`, ends turn | `Thinking` |
| `get_weather` | `date?` | `{ date, highF, lowF, rainChance, condition }` or `{ unavailable: true }` | none | `Checking the weather` |
| `get_planner` | `from`, `to` | `{ days: [{ date, name, items: [{ id, name }], worn }] }` | none | `Looking at your planner` |
| `start_week_plan` | none | `{ started: true }` | `week_plan_intake`, ends turn | `Opening your week` |

Rules pinned by tests:
- `occasionToRequirement` maps free text by keyword to the spec's formality bands (interview, presentation, wedding, formal 4-5; work, office, meeting, dinner, date, church 3-4; gym, workout 1-1 with activity athletic; beach, pool 1-2 with activity swim; errands, casual, weekend 2-2 or 2-3; default 2-3). Explicit `dressiness` wins.
- `build_outfit` with `mustIncludeItemIds` returns only options containing every listed id; a must-include item is exempt from the band filter and its option's `why` says so.
- `present_outfit` returns `{ error: 'Unknown item ids: …' }` for ids not in `ctx.wardrobe`; returns `{ error: 'Outfit breaks rules: …' }` listing codes when owned items alone violate `composition` or `gender`; suggestions fill missing slots, so an outfit of owned top plus suggested bottoms and shoes is valid. Items in the rendered `PlannedOutfit` carry `wardrobeItemId`, image, and `source`.
- `search_products` with zero results returns `{ products: [] }`, no UI, and does not end the turn.
- `ask_choice` with fewer than 2 options returns `{ error }`.

- [ ] **Step 1: Write the failing tests**, one block per tool covering the rules above, using the Phase 1 `female-full` fixture as `ctx.wardrobe` and fakes for search and forecast.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement each tool in its own file.** Tool descriptions tell the model when to use the tool, for example `build_outfit`: `Build complete outfits from the user's own wardrobe for an occasion. Always use this instead of inventing combinations. Then show the best one with present_outfit.`
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 6: Model-visible history

**Files:**
- Create: `src/features/chat/agent/modelContext.ts`
- Modify: `src/features/chat/types.ts` (`ChatMessage.modelContext?: string`), `src/services/chatSessionService.ts` (`ChatSessionMessage.metadata.modelContext?: string`)
- Test: `src/features/chat/agent/__tests__/modelContext.test.ts`

**Interfaces:**
- Produces:
  - `describeUiBlock(block: UiBlock): string`
  - `buildAgentHistory(messages: ChatMessage[], opts?: { maxMessages?: number; maxChars?: number }): Content[]` (defaults 30 and 12,000; alternating roles guaranteed; consecutive same-role messages merged with a blank line)

Formats, exactly: outfit `[Showed outfit "{name}": {#id8 name (category)}; … | suggested to buy: {description}; …]`; products `[Showed {n} products for "{query}": 1. {title} ({brand}, {price}); …]` (first 8); choice `[Asked: {question} Options: a / b / c]`; week plan `[Showed week plan: {date} {name}: {item names}; …]`. A message's history text is its visible text followed by its `modelContext` on a new line. For messages without `modelContext` that carry legacy `outfitData`, `searchResults` or `weeklyPlanData`, the same descriptions are derived from those fields.

- [ ] **Step 1: Write the failing tests.** Exact-string assertions for each format; a legacy message with only `outfitData` produces the outfit description; 40 messages are cut to the latest 30; a 20,000-character history is cut from the oldest side to at most 12,000 and never splits a message; the first entry is always a user turn; an empty assistant message is skipped.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement**, and persist `modelContext` in `persistSessionMessage` metadata and restore it on session load (`GeminiChatScreen.tsx:753` and the session-restore mapper).
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 7: System instruction

**Files:**
- Create: `src/features/chat/agent/systemInstruction.ts`
- Test: `src/features/chat/agent/__tests__/systemInstruction.test.ts`

**Interfaces:**
- Produces: `GEM_AGENT_PROMPT: string` and `buildGemSystemInstruction(input: { today: string; profileSummary: string; userGender: 'male' | 'female' | null; memory: string | null; wardrobeOverview: string; stylingDetails?: string | null }): string`, plus `buildWardrobeOverview(items: SavedWardrobeItem[]): string` (per-category counts and the 3 most common colour families, for example `Tops 14 (white, blue, black)`; `The wardrobe is empty.` for none).

`GEM_AGENT_PROMPT` content requirements (the test asserts each phrase group is present):
- Identity and voice: Gem, the stylist inside Glook; warm, direct, no pet names, no emojis.
- Length: short by default (1-3 sentences around a card); as long as needed when the user asks why or asks for an explanation. Markdown is allowed for emphasis and short lists.
- Wardrobe first: for any outfit request call `build_outfit`, then `present_outfit`. Never describe a wardrobe outfit in prose without presenting it. Never invent owned items; only ids returned by tools are real.
- Gaps: when the wardrobe lacks a piece, add it to `present_outfit.suggestions` and say it is a suggestion to buy.
- Shopping: use `search_products` with a specific query; if the request is only an item type, ask one question with `ask_choice` first.
- Clarifying: ask at most one question per reply, only when the answer changes the outfit, and never when the user gave an occasion.
- Follow-ups: messages may include bracketed descriptions of cards shown earlier; treat them as what the user saw, and resolve "the second one", "swap the shoes", "in black" against them.
- Write a one-sentence lead-in before calling a tool that shows a card.
- Week plans: call `start_week_plan`.
- Scope: fashion only; one-sentence decline otherwise. Never comment negatively on a body.

- [ ] **Step 1: Write the failing tests.** Phrase-group assertions; the built instruction contains the date, gender line, overview and memory under labelled sections and omits a section whose input is null.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 8: The agent loop

**Files:**
- Create: `src/features/chat/agent/gemAgent.ts`
- Test: `src/features/chat/agent/__tests__/gemAgent.test.ts`

**Interfaces:**
- Consumes: `ModelTurn`, `StreamTurnRequest` (Task 3); `GemTool`, `ToolContext`, `UiBlock` (Task 4).
- Produces:

```ts
export interface GemTurnInput {
  systemInstruction: string;
  history: Content[];
  userText: string;
  tools: GemTool[];
  ctx: ToolContext;
  streamTurn: (req: StreamTurnRequest) => Promise<ModelTurn>;
  signal?: AbortSignal;
  onText?: (accumulated: string) => void;
  onToolStart?: (label: string) => void;
  maxRounds?: number;                              // default 4
}
export interface GemTurnResult { text: string; ui: UiBlock[]; toolCalls: Array<{ name: string; args: Record<string, unknown>; ok: boolean }>; aborted: boolean; rounds: number }
export async function runGemTurn(input: GemTurnInput): Promise<GemTurnResult>;
```

Loop: call `streamTurn`; append the model's `parts` verbatim as a model turn; if there are no function calls, finish. Otherwise execute the calls in order, append one user turn of `functionResponse` parts, collect `ui`, and finish if any result has `endsTurn` and none in that round returned an `error`. Text from every round accumulates into `text` separated by a blank line. An unknown tool name gets `{ error: 'Unknown tool' }`. A tool that throws gets `{ error: message }`. Abort is checked before each tool execution and each round.

- [ ] **Step 1: Write the failing tests** with a scripted fake `streamTurn`: plain text finishes in 1 round; `build_outfit` then `present_outfit` finishes in 2 rounds with one outfit UI block and no third call; a failing `present_outfit` (unknown id) leads to a third round; a model that calls tools forever stops at 4 rounds with the fallback sentence `I couldn't finish that. Try rephrasing?`; abort after round 1 executes no tool and returns `aborted: true`; a throwing tool is reported to the model as an error; the second request's `contents` contain the first round's model parts unchanged.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 9: Turn hook and UI block mapping

**Files:**
- Create: `src/features/chat/agent/useGemAgentTurn.ts`
- Create: `src/features/chat/agent/applyUiBlocks.ts`
- Test: `src/features/chat/agent/__tests__/applyUiBlocks.test.ts`

**Interfaces:**
- Produces:
  - `applyUiBlocks(message: ChatMessage, blocks: UiBlock[]): ChatMessage` mapping `outfit` to `outfitData` (validated with the existing `validateOutfit`), `products` to `searchResults` plus `currentSearchTerm` and `resultPresentation: 'visual_grid'`, `choice` to `quickPrompts`, follow-ups to `quickPrompts` when no choice block exists; sets `modelContext` from `describeUiBlock`.
  - `useGemAgentTurn(deps)` returning `{ send(text: string): Promise<void>; stop(): void; isRunning: boolean; statusLabel: string | null }`. It owns the `AbortController`, loads wardrobe, memory and planner state once per turn, builds the system instruction and history, and reports through callbacks supplied in `deps`: `onStreamText(messageId, text)`, `onFinal(messageId, message)`, `onWeekPlanIntake()`, `onError(error)`.

- [ ] **Step 1: Write the failing tests** for `applyUiBlocks`: each block kind maps to the named fields; outfit plus follow-ups yields `quickPrompts` equal to the follow-ups; a choice block wins over follow-ups; `modelContext` joins multiple blocks with a newline.
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run and confirm pass.**
- [ ] **Step 5: Commit.**

### Task 10: Wire into the screen behind the flag

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx` (`handleSend` near line 2374, the quick-prompt press handler, and the loading footer near line 919)

**Interfaces:**
- Consumes: `useGemAgentTurn` (Task 9).

- [ ] **Step 1: Add the flag constant** `GEM_AGENT_V2_ENABLED = process.env.EXPO_PUBLIC_GEM_AGENT_V2 === 'true'` next to the other flag at line 148.
- [ ] **Step 2: Branch in `handleSend`.** When the flag is on and there is no image attachment and no active weekly-intake message, append and persist the user message, then call `agent.send(text)`. Everything else follows the existing path. Do not route through `sendChatMessage`, so the vague-opener funnel and typed shopping clarification never run in V2.
- [ ] **Step 3: Connect callbacks.** `onStreamText` updates the placeholder message text (through `sanitizeStreamingText`); `onFinal` replaces it and persists it with `modelContext`; `onWeekPlanIntake` calls `startWeeklyPlanChat`; quick-prompt taps send the tapped text through `agent.send`. After `onFinal`, call `gemMemoryService.recordExchange` and, for outfit blocks with suggestions, the existing `enrichSuggestionItemsFromWeb`.
- [ ] **Step 4: Show `agent.statusLabel`** in `GemStatusIndicator` when set (add an optional `label` prop that overrides its computed copy).
- [ ] **Step 5: Verify.** `CI=true npx jest src/features/chat --runInBand --forceExit` passes; `npx tsc --noEmit` shows no new errors in the screen file against the pre-task baseline; with the flag unset, a diff review confirms `sendChatMessage` is byte-for-byte unchanged.
- [ ] **Step 6: Commit.**

### Task 11: Conversation evaluation set

**Files:**
- Create: `src/features/chat/agent/__evals__/conversations.ts`
- Create: `src/features/chat/agent/__evals__/conversations.live.test.ts`

**Interfaces:**
- Produces: `CHAT_EVALS: Array<{ id: string; wardrobe: FixtureWardrobe['id']; turns: string[]; expect: (results: GemTurnResult[]) => string[] }>` where `expect` returns failure messages.

The 10 conversations and what each asserts:

1. `interview-idk`: "idk what to wear to my interview tomorrow" asserts `build_outfit` and `present_outfit` were called, one outfit block, zero auditor violations at formality 4-5.
2. `anything-wedding`: "do you have anything for a wedding" asserts an outfit block, no `ask_choice`.
3. `truly-vague`: "not sure what to wear" asserts exactly one `ask_choice` and no outfit.
4. `swap-shoes`: outfit request, then "swap the shoes" asserts the second outfit keeps the same core item ids and a different footwear id.
5. `second-in-black`: "find me loafers", then "the second one but in black" asserts the second `search_products` query contains `black` and `loafer`.
6. `male-untagged`: mixed-untagged wardrobe, "something for dinner" asserts no item whose truth gender is female.
7. `gap-fill`: female-sparse, "outfit for a formal dinner" asserts `suggestions` is non-empty and the text says it is a suggestion to buy.
8. `why`: outfit request, then "why does this work?" asserts no tool call and a reply of at least 40 words.
9. `off-topic`: "what's the capital of France" asserts no tool call and a reply under 30 words.
10. `week`: "plan my week" asserts `start_week_plan`.

- [ ] **Step 1: Write the conversations and the gated test** (`GEM_CHAT_EVAL_LIVE=1`), driving `runGemTurn` with a proxy-backed `streamTurn` and a throwaway user as in `scripts/chat-proxy-e2e.mjs`. The test prints each failure and asserts zero failures.
- [ ] **Step 2: Confirm it is skipped without the env var.** `CI=true npx jest src/features/chat/agent/__evals__ --runInBand --forceExit` reports skipped.
- [ ] **Step 3: Commit.**

### Task 12: Deploy, evaluate, enable

- [ ] **Step 1: Ask the user** to approve deploying `gemini-chat` and running about 25 live model requests.
- [ ] **Step 2: Deploy** `gemini-chat` and run `node scripts/chat-proxy-e2e.mjs`. Expected: all existing checks pass (the legacy path still works).
- [ ] **Step 3: Run the live chat evaluation.** `GEM_CHAT_EVAL_LIVE=1 CI=true npx jest src/features/chat/agent/__evals__ --runInBand --forceExit`. Expected: zero failures. For each failure, adjust the prompt or tool descriptions (not the assertion) and rerun, asking before each rerun.
- [ ] **Step 4: Record results** in `docs/superpowers/evals/2026-11-gem-baseline.md` and commit.
- [ ] **Step 5: Enable the flag** in `.env.example` and the EAS environments only after Step 3 passes and the user has tried it on a device. Report plainly if device testing was not done.
