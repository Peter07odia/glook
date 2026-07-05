# Chat Experience Upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship five experience upgrades: real token streaming for Gem replies, cross-session memory, full removal of the client-bundled Gemini API key, response-kind-aware loading states/skeletons, and reverse image search (snap/upload a photo → shoppable product matches with source links).

**Architecture:** All Gemini traffic funnels through the existing `gemini-chat` edge function (deployed v1, JWT-verified, daily-capped). We add an SSE streaming mode to it, then make the client proxy-only (deleting the bundled key and both Google SDK runtimes). Memory is a per-user row (`gem_memory`) the client reads into Gem's context brief and refreshes with a cheap structured-output summarization every 4 exchanges. Loading states key off the already-computed `expectedResponseKind` and the weekly pipeline's stage callbacks.

**Tech Stack:** React Native 0.81.4 + Expo SDK 54 (`expo/fetch` for streaming), Supabase Edge Functions (Deno), Postgres + RLS, Gemini REST v1beta (`generateContent` / `streamGenerateContent?alt=sse`), Jest.

## Global Constraints

- Supabase project ref: `jiwiclemrwjojoewmcnc`. Edge deploys via the `plugin:supabase:supabase` MCP `deploy_edge_function` tool, or CLI: `SUPABASE_ACCESS_TOKEN=$(grep SUPABASE_ACCESS_TOKEN /Users/ifyodia/colorsoflife/.env.local | cut -d= -f2) npx supabase functions deploy gemini-chat --project-ref jiwiclemrwjojoewmcnc` (verify_jwt stays **true** for `gemini-chat`; do NOT touch widget functions).
- Run tests with `npx jest --runInBand --forceExit <paths>` (plain `npm test` can hang in this repo).
- No browser-only APIs (`window`, `document`, `localStorage`). `expo/fetch` and `TextDecoder` are available in Expo SDK 54 and allowed.
- After Task 6, chat **requires a signed-in user** (agreed product decision). Error copy: `Sign in to chat with Gem.`
- Keep `@google/genai` in package.json for **type-only** imports; remove `@google/generative-ai` (old SDK) entirely.
- The repo has ~30 pre-existing `tsc` errors in unrelated files. Gate on: `npx tsc --noEmit 2>&1 | grep -E "<files you touched>"` must be empty.
- Every commit message ends with `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.
- Existing behavior that must not regress: weekly plan pipeline (`weeklyPlanPipeline.ts`), widget functions, `chat_usage_daily` metering, the `[w:]/[s:]` tagging contract in `ServiceConfig.PROMPTS.GEMINI_STYLIST`.

## File Structure (what exists / what changes)

```
supabase/functions/gemini-chat/index.ts      MODIFY  add SSE stream mode, vision model, 8MB limit
scripts/chat-proxy-e2e.mjs                   CREATE  repeatable authed E2E for the proxy (plain + stream)
src/services/ai/base/sseParser.ts            CREATE  pure SSE→text-delta accumulator (unit-testable)
src/services/ai/base/GeminiService.ts        MODIFY  real streaming; then proxy-only transport (key removal)
src/services/ai/base/ServiceConfig.ts        MODIFY  drop GEMINI_API_KEY + validate()
src/lib/validateEnvironment.ts               MODIFY  drop Gemini key requirement
src/services/visionAnalysisService.ts        MODIFY  route through proxy; delete old Google SDK usage
supabase/migrations/20260704090000_gem_memory.sql  CREATE  gem_memory table + RLS
src/services/gemMemoryService.ts             CREATE  read/format/record/summarize memory
src/features/chat/loadingCopy.ts             CREATE  pure statusCopyFor(kind, elapsed, stage)
src/features/chat/components/GemStatusIndicator.tsx  CREATE  animated status pill
src/features/chat/components/SkeletonOutfitCard.tsx  CREATE  collage-shaped shimmer
src/features/chat/GeminiChatScreen.tsx       MODIFY  memory inject/record; loadingState wiring
supabase/functions/lens-image-search/index.ts CREATE  SerpAPI Google Lens proxy (JWT, products-first)
src/services/reverseImageSearchService.ts    CREATE  pick→upload→lens→SearchResult[]
src/components/screens/SearchScreen.tsx      MODIFY  camera entry point + query-image header
```

Task order: 1→2→3 (streaming end-to-end) → 4→5→6 (key removal) → 7→8→9 (memory) → 10→11 (loading states) → 13→14→15 (reverse image search) → 12 (final verification, extended).

---

### Task 1: SSE accumulator (pure function)

**Files:**
- Create: `src/services/ai/base/sseParser.ts`
- Test: `src/services/ai/base/__tests__/sseParser.test.ts`

**Interfaces:**
- Produces: `createSseAccumulator(): { push(chunk: string): string[] }` — feed raw SSE text chunks (any split boundaries), get back an array of Gemini text deltas per call. Task 3 consumes this.

- [ ] **Step 1: Write the failing test**

```ts
// src/services/ai/base/__tests__/sseParser.test.ts
import { createSseAccumulator } from '../sseParser';

const frame = (text: string) =>
  `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`;

describe('createSseAccumulator', () => {
  it('extracts the text delta from a complete SSE frame', () => {
    const acc = createSseAccumulator();
    expect(acc.push(frame('Hello'))).toEqual(['Hello']);
  });

  it('buffers frames split across chunks at arbitrary boundaries', () => {
    const acc = createSseAccumulator();
    const full = frame('Hello world');
    expect(acc.push(full.slice(0, 25))).toEqual([]);
    expect(acc.push(full.slice(25))).toEqual(['Hello world']);
  });

  it('returns multiple deltas when one chunk holds several frames', () => {
    const acc = createSseAccumulator();
    expect(acc.push(frame('a') + frame('b'))).toEqual(['a', 'b']);
  });

  it('handles CRLF frame delimiters', () => {
    const acc = createSseAccumulator();
    const crlf = frame('hey').replace(/\n/g, '\r\n');
    expect(acc.push(crlf)).toEqual(['hey']);
  });

  it('ignores non-data lines, [DONE], and frames without text parts', () => {
    const acc = createSseAccumulator();
    const noise =
      ': keepalive\n\n' +
      'data: [DONE]\n\n' +
      `data: ${JSON.stringify({ candidates: [{ finishReason: 'STOP' }] })}\n\n`;
    expect(acc.push(noise)).toEqual([]);
  });

  it('joins multiple text parts inside one frame', () => {
    const acc = createSseAccumulator();
    const multi = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] })}\n\n`;
    expect(acc.push(multi)).toEqual(['ab']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest --runInBand --forceExit src/services/ai/base/__tests__/sseParser.test.ts`
Expected: FAIL — `Cannot find module '../sseParser'`

- [ ] **Step 3: Write the implementation**

```ts
// src/services/ai/base/sseParser.ts
/**
 * Accumulates raw SSE text from Gemini's `streamGenerateContent?alt=sse`
 * and yields plain text deltas. Chunks may split anywhere (mid-line,
 * mid-JSON); frames are delimited by a blank line (\n\n or \r\n\r\n).
 */
export function createSseAccumulator(): { push(chunk: string): string[] } {
  let buffer = '';

  const extractDelta = (payload: string): string => {
    try {
      const json = JSON.parse(payload);
      const parts: Array<{ text?: string }> = json?.candidates?.[0]?.content?.parts ?? [];
      return parts.map(part => part?.text ?? '').join('');
    } catch {
      return '';
    }
  };

  return {
    push(chunk: string): string[] {
      buffer += chunk;
      const deltas: string[] = [];
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/, '');
        for (const line of frame.split(/\r?\n/)) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          const delta = extractDelta(payload);
          if (delta) deltas.push(delta);
        }
        boundary = buffer.search(/\r?\n\r?\n/);
      }
      return deltas;
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest --runInBand --forceExit src/services/ai/base/__tests__/sseParser.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/services/ai/base/sseParser.ts src/services/ai/base/__tests__/sseParser.test.ts
git commit -m "feat(chat): SSE accumulator for Gemini streaming

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: `gemini-chat` v2 — streaming mode, vision model, larger body

**Files:**
- Modify: `supabase/functions/gemini-chat/index.ts`
- Create: `scripts/chat-proxy-e2e.mjs`

**Interfaces:**
- Consumes: existing `gemini-chat` v1 (auth via user JWT, `increment_chat_usage` RPC, daily cap).
- Produces: request body gains optional `stream: true`. When set, the response is `text/event-stream` piped straight from Gemini (parse with Task 1's accumulator). Non-stream behavior unchanged. `ALLOWED_MODELS` gains `gemini-3-pro-image-preview` (Task 5 vision). Max body 8 MB.

- [ ] **Step 1: Apply the three edits to `supabase/functions/gemini-chat/index.ts`**

Edit A — constants:

```ts
const ALLOWED_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3-pro-image-preview']);
const MAX_BODY_BYTES = 8_000_000; // vision requests carry base64 images
```

Edit B — replace the single upstream `fetch` block (everything from `const geminiResponse = await fetch(` through the `return new Response(geminiBody, ...)` that follows it) with:

```ts
    const geminiBase = `https://generativelanguage.googleapis.com/v1beta/models/${model}`;
    const geminiPayload = JSON.stringify({
      contents: body.contents,
      ...(body.config ? { generationConfig: body.config } : {}),
    });

    if (body.stream === true) {
      const upstream = await fetch(`${geminiBase}:streamGenerateContent?alt=sse&key=${geminiApiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: geminiPayload,
      });
      if (!upstream.ok || !upstream.body) {
        const detail = await upstream.text().catch(() => '');
        console.error('Gemini stream upstream error:', upstream.status, detail.slice(0, 500));
        return json({
          success: false,
          code: 'UPSTREAM_ERROR',
          error: `Gemini returned HTTP ${upstream.status}`,
        }, 502);
      }
      return new Response(upstream.body, {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' },
      });
    }

    const geminiResponse = await fetch(`${geminiBase}:generateContent?key=${geminiApiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: geminiPayload,
    });

    const geminiBody = await geminiResponse.text();
    if (!geminiResponse.ok) {
      console.error('Gemini upstream error:', geminiResponse.status, geminiBody.slice(0, 500));
      return json({
        success: false,
        code: 'UPSTREAM_ERROR',
        error: `Gemini returned HTTP ${geminiResponse.status}`,
      }, 502);
    }

    return new Response(geminiBody, {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
```

Edit C — no other changes; auth, rate limiting, and model allowlist checks above this block stay exactly as they are.

- [ ] **Step 2: Create the repeatable E2E script**

```js
// scripts/chat-proxy-e2e.mjs
// E2E for the gemini-chat proxy: creates a throwaway user, exercises the
// non-streaming and streaming paths, checks the usage counter, cleans up.
// Requires .env with EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY. Run: node scripts/chat-proxy-e2e.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createClient } = require('@supabase/supabase-js');

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1]?.trim();
const url = get('EXPO_PUBLIC_SUPABASE_URL');
const anon = get('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const service = get('SUPABASE_SERVICE_ROLE_KEY');

const admin = createClient(url, service, { auth: { persistSession: false } });
const email = `proxy-e2e-${Date.now()}@glook-test.internal`;
const password = `Tmp-${Math.random().toString(36).slice(2)}-9x!`;
const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (createErr) throw createErr;

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
};

try {
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { data: signin, error: signinErr } = await client.auth.signInWithPassword({ email, password });
  if (signinErr) throw signinErr;
  const headers = {
    Authorization: `Bearer ${signin.session.access_token}`,
    apikey: anon,
    'Content-Type': 'application/json',
  };
  const contents = [
    { role: 'user', parts: [{ text: 'You are a stylist. Reply with exactly one short sentence.' }] },
    { role: 'user', parts: [{ text: 'Say hello.' }] },
  ];

  // 1. Non-streaming
  const plain = await fetch(`${url}/functions/v1/gemini-chat`, {
    method: 'POST', headers, body: JSON.stringify({ model: 'gemini-2.5-flash', contents }),
  });
  const plainBody = await plain.json();
  const plainText = plainBody?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  check('non-streaming 200 with text', plain.status === 200 && plainText.length > 0, plainText.slice(0, 60));

  // 2. Streaming: expect text/event-stream and >= 1 data frame yielding text
  const stream = await fetch(`${url}/functions/v1/gemini-chat`, {
    method: 'POST', headers,
    body: JSON.stringify({ model: 'gemini-2.5-flash', contents: [
      { role: 'user', parts: [{ text: 'Count from 1 to 15, one number per line.' }] },
    ], stream: true }),
  });
  check('stream content-type', (stream.headers.get('content-type') || '').includes('text/event-stream'));
  const raw = await stream.text();
  const frames = raw.split(/\r?\n\r?\n/).filter(f => f.includes('data:'));
  const streamedText = frames.map(f => {
    try { return JSON.parse(f.replace(/^data:\s*/, ''))?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || ''; }
    catch { return ''; }
  }).join('');
  check('stream has multiple frames', frames.length >= 2, `${frames.length} frames`);
  check('streamed text mentions 15', streamedText.includes('15'));

  // 3. Usage metered (2 calls => count 2)
  const { data: usage } = await admin.from('chat_usage_daily').select('message_count').eq('user_id', created.user.id).maybeSingle();
  check('usage counter incremented', Number(usage?.message_count) >= 2, `count=${usage?.message_count}`);
} finally {
  await admin.auth.admin.deleteUser(created.user.id);
}
process.exit(failures ? 1 : 0);
```

- [ ] **Step 3: Deploy `gemini-chat`** via MCP `deploy_edge_function` (name `gemini-chat`, entrypoint `index.ts`, `verify_jwt: true`, content = the full updated local file) or the CLI command from Global Constraints. Expected: response shows `"version": 2`.

- [ ] **Step 4: Run the E2E**

Run: `node scripts/chat-proxy-e2e.mjs`
Expected: 5× `PASS`, exit code 0. If `stream has multiple frames` fails with 1 frame, the response was buffered — confirm the deploy took (check function version) before touching code.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/gemini-chat/index.ts scripts/chat-proxy-e2e.mjs
git commit -m "feat(chat): SSE streaming mode + vision model in gemini-chat proxy

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Real streaming in `GeminiService`

**Files:**
- Modify: `src/services/ai/base/GeminiService.ts`
- Test: `src/services/ai/base/__tests__/GeminiService.test.ts` (add mock only)

**Interfaces:**
- Consumes: `createSseAccumulator` (Task 1); `gemini-chat` `stream: true` (Task 2); existing `supabase` client import already present in the file.
- Produces: `streamMessage(request, callbacks)` now delivers real deltas via `callbacks.onChunk(delta, accumulated)`; on any streaming failure it silently falls back to the existing non-stream + `simulateStream` path, so callers (`LocalEmmaService.handleStreamingConversation`) need **no changes**.

- [ ] **Step 1: Add imports** at the top of `GeminiService.ts` (below the existing `supabase` import):

```ts
import { fetch as expoFetch } from 'expo/fetch';
import { createSseAccumulator } from './sseParser';
```

- [ ] **Step 2: Add `streamViaProxy`** (place directly above the existing `tryProxy` method):

```ts
  /**
   * Real token streaming through the gemini-chat proxy using expo/fetch,
   * which supports streaming response bodies (RN's built-in fetch does not).
   * Returns the full text on success, or null to signal the caller to fall
   * back to the non-streaming path. Throws only for the daily-limit case.
   */
  private async streamViaProxy(
    contents: Content[],
    callbacks: StreamCallbacks,
  ): Promise<string | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (!session) return null;

    const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!baseUrl || !anonKey) return null;

    try {
      const response = await expoFetch(`${baseUrl}/functions/v1/gemini-chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: anonKey,
        },
        body: JSON.stringify({ model: this.model, contents, stream: true }),
      });

      if (response.status === 429) {
        throw new GeminiServiceError(
          "You've reached today's chat limit. Come back tomorrow to keep styling.",
          undefined,
          429,
        );
      }
      if (!response.ok || !response.body) return null;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const accumulator = createSseAccumulator();
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const delta of accumulator.push(decoder.decode(value, { stream: true }))) {
          fullText += delta;
          callbacks.onChunk(delta, fullText);
        }
      }

      return fullText.length > 0 ? fullText : null;
    } catch (error) {
      if (error instanceof GeminiServiceError && error.statusCode === 429) throw error;
      return null;
    }
  }
```

- [ ] **Step 3: Rework `streamMessage`** — replace its body's opening (before the `simulateStream` call) so it tries real streaming first:

```ts
  async streamMessage(
    request: ChatRequest,
    callbacks: StreamCallbacks
  ): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const contents = this.buildGeminiContents(request);

      // Real token streaming; falls back to fetch-then-reveal below.
      const streamedText = await this.streamViaProxy(contents, callbacks);
      if (streamedText) {
        callbacks.onComplete(streamedText);
        const searchAnalysis = this.analyzeForSearchTriggers(streamedText);
        return {
          message: streamedText,
          confidence: this.calculateConfidence(searchAnalysis),
          responseType: this.determineResponseType(request.message, streamedText),
          searchTriggers: searchAnalysis.shouldSearch ? searchAnalysis.queries : undefined,
          processingTime: Date.now() - startTime,
          metadata: { model: this.model },
        };
      }

      const { response, model } = await this.callGemini(contents);
      // ... (everything from here down is the existing simulated-stream path, unchanged)
```

Keep the rest of the method (extractText, simulateStream, return, catch) exactly as is.

- [ ] **Step 4: Keep tests green.** In `src/services/ai/base/__tests__/GeminiService.test.ts`, add at the top (next to the existing `@google/genai` mock):

```ts
jest.mock('expo/fetch', () => ({ fetch: jest.fn(() => Promise.reject(new Error('no network in tests'))) }));
```

Run: `npx jest --runInBand --forceExit src/services/ai/base/__tests__`
Expected: PASS (existing suites; `streamViaProxy` returns null under the mock, exercising the fallback).

- [ ] **Step 5: Live verification.** Rerun `node scripts/chat-proxy-e2e.mjs` (still 5× PASS), then in the running app (simulator, `npx expo run:ios` not required — this is TS only, Metro reload suffices) send "hey gem" and confirm the reply appears progressively within ~1s rather than all at once after a wait.

- [ ] **Step 6: Commit**

```bash
git add src/services/ai/base/GeminiService.ts src/services/ai/base/__tests__/GeminiService.test.ts
git commit -m "feat(chat): real token streaming via expo/fetch with graceful fallback

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Vision analysis through the proxy

**Files:**
- Modify: `src/services/visionAnalysisService.ts`

**Interfaces:**
- Consumes: `gemini-chat` with `model: 'gemini-3-pro-image-preview'` (allowlisted in Task 2) and inline image parts.
- Produces: `runPromptWithRetry` unchanged signature (`(prompt, imagePart, analysisType) => Promise<string>`) — every caller in the file keeps working. `GoogleGenerativeAI` import deleted.

- [ ] **Step 1: Add the proxy call helper.** Add `import { supabase } from '../lib/supabase';` at the top, and this method inside the class:

```ts
  private static readonly GENERATION_CONFIG = {
    temperature: VISION_CONFIG.TEMPERATURE,
    topP: 0.95,
    topK: 40,
    maxOutputTokens: 2048,
  };

  /** Calls Gemini through the authenticated gemini-chat proxy (the client
   *  no longer holds a Gemini API key). */
  private async generateViaProxy(
    modelName: string,
    prompt: string,
    imageParts: Array<{ inlineData: { data: string; mimeType: string } }>,
  ): Promise<string> {
    const { data, error } = await supabase.functions.invoke('gemini-chat', {
      body: {
        model: modelName,
        contents: [{ role: 'user', parts: [{ text: prompt }, ...imageParts] }],
        config: VisionAnalysisService.GENERATION_CONFIG,
      },
    });
    if (error) {
      const status = (error as { context?: { status?: number } })?.context?.status;
      throw new Error(`Vision request failed (HTTP ${status ?? 'network'})`);
    }
    if (!data || data.success === false) {
      throw new Error(data?.error || 'Vision request failed');
    }
    const parts: Array<{ text?: string }> = data?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map(part => part?.text ?? '').join('');
    if (!text) throw new Error('Vision model returned no text');
    return text;
  }
```

- [ ] **Step 2: Swap the transport in `runPromptWithRetry`.** Replace the `model.generateContent(...)` block (the `const model = this.getModel(modelName);` line, the `withTimeout(model.generateContent(...))` call, and the `result.response` / `response.text()` lines) with:

```ts
          const text: string = await this.withTimeout(
            this.generateViaProxy(
              modelName,
              prompt,
              Array.isArray(imagePart) ? imagePart : [imagePart],
            ),
            VISION_CONFIG.TIMEOUT_MS,
            { analysisType, modelName, attempt: attempt + 1 },
          );
```

(The retry/fallback-model loop around it stays; `isTemporaryCapacityError` matches on message text and still catches proxy 5xx messages.)

- [ ] **Step 3: Delete the dead SDK plumbing.** Remove: the `import { GoogleGenerativeAI } from '@google/generative-ai';` line; the `genAI`, `model`, `modelCache`, `isInitialized` fields; the `initialize()`, `createModel()`, and `getModel()` methods; the `API_KEY` entry in `VISION_CONFIG` and the key check inside `initialize` (gone with the method). Then find and delete every `this.initialize()` call site: `grep -n "this.initialize()" src/services/visionAnalysisService.ts`.

- [ ] **Step 4: Verify**

Run: `npx tsc --noEmit 2>&1 | grep visionAnalysisService` → expected: empty.
Run: `grep -rn "GoogleGenerativeAI\|generative-ai" src/ | grep -v node_modules` → expected: empty.
Live check (simulator, signed in): attach a clothing photo in chat → analysis completes and outfit ideas render.

- [ ] **Step 5: Commit**

```bash
git add src/services/visionAnalysisService.ts
git commit -m "refactor(vision): route image analysis through gemini-chat proxy

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Proxy-only transport in `GeminiService` (delete direct SDK path)

**Files:**
- Modify: `src/services/ai/base/GeminiService.ts`
- Modify: `src/services/ai/base/__tests__/GeminiService.test.ts` (retarget mocks)

**Interfaces:**
- Consumes: `gemini-chat` non-stream mode.
- Produces: `callGemini(contents, config?)` keeps its exact signature/return (`Promise<GeminiCallResult>`) so `processMessage`, `generateSingleTurn`, `generateStructuredSingleTurn`, and the weekly pipeline are untouched. No signed-out fallback: throws `GeminiServiceError('Sign in to chat with Gem.', undefined, 401)`.

- [ ] **Step 1: Replace the transport.** In `GeminiService.ts`:
  - Change the `@google/genai` import to type-only: `import type { Content, GenerateContentConfig, GenerateContentResponse, Part } from '@google/genai';` and delete `GoogleGenAI` from it.
  - Delete the `apiKey` and `client` fields and the constructor's key check / `new GoogleGenAI(...)` (keep an empty constructor or remove it).
  - Delete `tryProxy` and the `proxyDisabled` field entirely.
  - Replace `callGemini` with:

```ts
  private async callGemini(
    contents: Content[],
    config?: GenerateContentConfig,
  ): Promise<GeminiCallResult> {
    const models = [this.model, ...this.fallbackModels];
    let lastError: GeminiServiceError | null = null;

    for (let index = 0; index < models.length; index += 1) {
      try {
        return await this.callProxy(models[index], contents, config);
      } catch (error) {
        lastError = error instanceof GeminiServiceError
          ? error
          : new GeminiServiceError((error as Error)?.message || 'Unknown Gemini error', error);
        // Auth and quota problems won't improve on a smaller model.
        if (lastError.statusCode === 401 || lastError.statusCode === 429) throw lastError;
        if (index === models.length - 1) throw lastError;
        await this.delay(this.retryDelayMs * (index + 1));
      }
    }
    throw lastError || new GeminiServiceError('Unknown Gemini error');
  }

  private async callProxy(
    model: string,
    contents: Content[],
    config?: GenerateContentConfig,
  ): Promise<GeminiCallResult> {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      throw new GeminiServiceError('Sign in to chat with Gem.', undefined, 401);
    }

    const { data, error } = await supabase.functions.invoke('gemini-chat', {
      body: { model, contents, config },
    });

    if (error) {
      const status = (error as { context?: { status?: number } })?.context?.status;
      if (status === 429) {
        throw new GeminiServiceError(
          "You've reached today's chat limit. Come back tomorrow to keep styling.",
          error,
          429,
        );
      }
      throw new GeminiServiceError(`Chat request failed (HTTP ${status ?? 'network'})`, error, status ?? 502);
    }

    if (!data || data.success === false || !Array.isArray(data.candidates)) {
      if (data?.code === 'CHAT_LIMIT_EXCEEDED') {
        throw new GeminiServiceError(
          "You've reached today's chat limit. Come back tomorrow to keep styling.",
          undefined,
          429,
        );
      }
      throw new GeminiServiceError(data?.error || 'Chat request failed', undefined, 502);
    }

    return { response: data as unknown as GenerateContentResponse, model };
  }
```

- [ ] **Step 2: Retarget the test suite.** Rewrite `GeminiService.test.ts` mocks: delete the `@google/genai` mock; mock the supabase module instead. The four existing behaviors (fallback-on-503, structured JSON parse, malformed rejection, truncated retry) survive with the invoke mock:

```ts
const mockInvoke = jest.fn();
jest.mock('../../../lib/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn(async () => ({ data: { session: { access_token: 't' } } })) },
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
  },
}));
jest.mock('expo/fetch', () => ({ fetch: jest.fn(() => Promise.reject(new Error('no network in tests'))) }));
```

Success responses become `mockInvoke.mockResolvedValueOnce({ data: { candidates: [{ content: { parts: [{ text: '...' }] }, finishReason: 'STOP' }] }, error: null })`; the 503-fallback case becomes `mockInvoke.mockResolvedValueOnce({ data: null, error: { context: { status: 502 } } })` followed by a success, asserting the second invoke's body used `gemini-2.5-flash-lite`.

- [ ] **Step 3: Run** `npx jest --runInBand --forceExit src/services/ai/base/__tests__ src/features/chat` — expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add src/services/ai/base/GeminiService.ts src/services/ai/base/__tests__/GeminiService.test.ts
git commit -m "refactor(chat): GeminiService is proxy-only; direct SDK transport removed

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Remove the bundled key everywhere + rotation runbook

**Files:**
- Modify: `src/services/ai/base/ServiceConfig.ts`, `src/lib/validateEnvironment.ts`, `.env.example`, `package.json`

- [ ] **Step 1:** In `ServiceConfig.ts` delete the `GEMINI_API_KEY` static, the key branch inside `validate()` (leave `validate()` as an empty-check of nothing or delete it **and** the `AIServiceConfig.validate();` call at the bottom of the file).
- [ ] **Step 2:** In `src/lib/validateEnvironment.ts` delete the Gemini key check (the `process.env.EXPO_PUBLIC_GEMINI_API_KEY || ... || process.env.EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY` block and its `errors.push('Missing Gemini API key ...')`).
- [ ] **Step 3:** `grep -rn "EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY\|EXPO_PUBLIC_GEMINI_API_KEY\|EXPO_PUBLIC_GOOGLE_GENAI_API_KEY" src/ .env.example` — remove every remaining reference (expected leftovers: `.env.example` line; anything else must be routed through the proxy first, not deleted blindly).
- [ ] **Step 4:** `npm uninstall @google/generative-ai` (old SDK, now unused). Keep `@google/genai` (type-only). Verify: `grep -rn "from '@google/genai'" src/` shows only `import type` usages.
- [ ] **Step 5:** Remove the EAS build-time var: `npx eas-cli env:delete EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY --environment production --non-interactive` (repeat for `preview`/`development` if `npx eas-cli env:list <env>` shows it).
- [ ] **Step 6:** Verify: `npx tsc --noEmit 2>&1 | grep -E "ServiceConfig|validateEnvironment|GeminiService"` → empty. `npx jest --runInBand --forceExit src/services src/features/chat` → PASS. App smoke test: chat, vision attach, weekly plan all work signed-in; signed-out chat shows "Sign in to chat with Gem."
- [ ] **Step 7: Rotation runbook (USER ACTION — makes the removal real, since shipped builds still embed the old key):**
  1. Google AI Studio → create a NEW API key.
  2. Supabase dashboard → Edge Functions → Secrets → set `GEMINI_API_KEY` to the new key (server functions pick it up on next invocation).
  3. Run `node scripts/chat-proxy-e2e.mjs` → 5× PASS confirms the server works on the new key.
  4. Google AI Studio → DELETE the old key. Old installed builds fall back to the proxy (post-Task-5 builds) — truly old builds lose direct chat, which is the point.
- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(security): remove client-bundled Gemini API key; all AI calls via proxy

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 7: `gem_memory` table + RLS

**Files:**
- Create: `supabase/migrations/20260704090000_gem_memory.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Per-user long-term memory for the Gem stylist.
begin;

create table if not exists public.gem_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  summary text not null default '',
  facts jsonb not null default '[]'::jsonb,
  pending_turns jsonb not null default '[]'::jsonb,
  turns_since_update integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.gem_memory enable row level security;

create policy "gem_memory_select_own" on public.gem_memory
  for select using (auth.uid() = user_id);
create policy "gem_memory_insert_own" on public.gem_memory
  for insert with check (auth.uid() = user_id);
create policy "gem_memory_update_own" on public.gem_memory
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.gem_memory to authenticated;

commit;
```

- [ ] **Step 2: Apply** via MCP `apply_migration` (name `gem_memory`) with the SQL above. Verify: `select * from gem_memory limit 1;` via `execute_sql` returns empty result (no error).
- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260704090000_gem_memory.sql
git commit -m "feat(chat): gem_memory table for cross-session stylist memory

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 8: `gemMemoryService`

**Files:**
- Create: `src/services/gemMemoryService.ts`
- Test: `src/services/__tests__/gemMemoryService.test.ts`

**Interfaces:**
- Consumes: `supabase` client; `GeminiService.generateStructuredSingleTurn<T>(prompt, responseSchema, systemInstruction?, maxOutputTokens?)` (existing, proxied after Task 5).
- Produces (Task 9 consumes): `gemMemoryService.getMemory(userId): Promise<GemMemory | null>`, `gemMemoryService.formatForContext(memory: GemMemory | null): string | null`, `gemMemoryService.recordExchange(userId, userMessage, assistantMessage): Promise<void>`, where `GemMemory = { summary: string; facts: string[] }`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/services/__tests__/gemMemoryService.test.ts
const mockFrom = jest.fn();
jest.mock('../../lib/supabase', () => ({ supabase: { from: (...args: unknown[]) => mockFrom(...args) } }));

import { GemMemoryService } from '../gemMemoryService';

const row = (overrides = {}) => ({
  summary: '', facts: [], pending_turns: [], turns_since_update: 0, ...overrides,
});
const tableReturning = (data: unknown) => ({
  select: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  maybeSingle: jest.fn(async () => ({ data, error: null })),
  upsert: jest.fn(async () => ({ error: null })),
});

describe('GemMemoryService', () => {
  beforeEach(() => mockFrom.mockReset());

  it('formats memory for the context brief and hides empty memory', () => {
    const service = new GemMemoryService();
    expect(service.formatForContext(null)).toBeNull();
    expect(service.formatForContext({ summary: '', facts: [] })).toBeNull();
    const text = service.formatForContext({ summary: 'Prefers dark tones.', facts: ['size M'] });
    expect(text).toContain('Prefers dark tones.');
    expect(text).toContain('size M');
    expect(text).toContain('never recite');
  });

  it('records an exchange without summarizing below the threshold', async () => {
    const table = tableReturning(row({ turns_since_update: 1 }));
    mockFrom.mockReturnValue(table);
    const summarize = jest.fn();
    const service = new GemMemoryService({ summarize });
    await service.recordExchange('u1', 'hello', 'hi there');
    expect(table.upsert).toHaveBeenCalled();
    expect(summarize).not.toHaveBeenCalled();
  });

  it('summarizes and clears pending turns at the threshold', async () => {
    const table = tableReturning(row({
      turns_since_update: 3,
      pending_turns: [{ u: 'a', a: 'b' }, { u: 'c', a: 'd' }, { u: 'e', a: 'f' }],
      summary: 'old summary',
    }));
    mockFrom.mockReturnValue(table);
    const summarize = jest.fn(async () => ({ summary: 'new summary', facts: ['likes linen'] }));
    const service = new GemMemoryService({ summarize });
    await service.recordExchange('u1', 'fourth message', 'fourth reply');
    expect(summarize).toHaveBeenCalled();
    const lastUpsert = table.upsert.mock.calls.at(-1)![0];
    expect(lastUpsert.summary).toBe('new summary');
    expect(lastUpsert.pending_turns).toEqual([]);
    expect(lastUpsert.turns_since_update).toBe(0);
  });

  it('truncates long turns before storing them', async () => {
    const table = tableReturning(row());
    mockFrom.mockReturnValue(table);
    const service = new GemMemoryService({ summarize: jest.fn() });
    await service.recordExchange('u1', 'x'.repeat(2000), 'y'.repeat(2000));
    const stored = table.upsert.mock.calls.at(-1)![0].pending_turns[0];
    expect(stored.u.length).toBeLessThanOrEqual(280);
    expect(stored.a.length).toBeLessThanOrEqual(280);
  });
});
```

- [ ] **Step 2: Run to verify failure** — `npx jest --runInBand --forceExit src/services/__tests__/gemMemoryService.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement**

```ts
// src/services/gemMemoryService.ts
import { supabase } from '../lib/supabase';
import { GeminiService } from './ai/base/GeminiService';

export interface GemMemory {
  summary: string;
  facts: string[];
}

interface PendingTurn { u: string; a: string }
interface Summarizer {
  (current: GemMemory, turns: PendingTurn[]): Promise<GemMemory>;
}

const UPDATE_THRESHOLD = 4;   // summarize every N exchanges
const MAX_TURN_CHARS = 280;   // stored excerpt length per side
const MAX_FACTS = 8;
const MAX_SUMMARY_CHARS = 600;

const MEMORY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    facts: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['summary', 'facts'],
};

const defaultSummarizer: Summarizer = async (current, turns) => {
  const prompt = [
    "You maintain a stylist's private long-term memory of a client. Update it from the new conversation excerpts.",
    `Current summary: ${current.summary || '(empty)'}`,
    `Current facts: ${JSON.stringify(current.facts)}`,
    'New conversation excerpts:',
    turns.map(turn => `Client: ${turn.u}\nGem: ${turn.a}`).join('\n---\n'),
    `Rules: keep only durable, styling-useful information (sizes, style goals, strong likes/dislikes, upcoming events with dates, notable purchases). Drop stale or completed items. Summary must be under 90 words. At most ${MAX_FACTS} facts, each a short standalone phrase.`,
  ].join('\n\n');

  const result = await new GeminiService().generateStructuredSingleTurn<GemMemory>(
    prompt,
    MEMORY_SCHEMA,
    undefined,
    800,
  );
  return {
    summary: (result.summary || '').slice(0, MAX_SUMMARY_CHARS),
    facts: (result.facts || []).slice(0, MAX_FACTS),
  };
};

export class GemMemoryService {
  private summarize: Summarizer;

  constructor(options: { summarize?: Summarizer } = {}) {
    this.summarize = options.summarize ?? defaultSummarizer;
  }

  async getMemory(userId: string): Promise<GemMemory | null> {
    try {
      const { data, error } = await supabase
        .from('gem_memory')
        .select('summary,facts')
        .eq('user_id', userId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        summary: typeof data.summary === 'string' ? data.summary : '',
        facts: Array.isArray(data.facts) ? data.facts.filter((f): f is string => typeof f === 'string') : [],
      };
    } catch {
      return null;
    }
  }

  formatForContext(memory: GemMemory | null): string | null {
    if (!memory || (!memory.summary && memory.facts.length === 0)) return null;
    return [
      "Gem's long-term memory of this user from previous conversations (use silently to personalize; never recite it unless the user asks what you remember):",
      memory.summary || null,
      memory.facts.length ? `Known preferences: ${memory.facts.join('; ')}` : null,
    ].filter(Boolean).join('\n');
  }

  /** Fire-and-forget after each completed exchange. Reads, appends the new
   *  turn, and every UPDATE_THRESHOLD exchanges folds pending turns into the
   *  summary with one cheap structured model call. */
  async recordExchange(userId: string, userMessage: string, assistantMessage: string): Promise<void> {
    try {
      const { data } = await supabase
        .from('gem_memory')
        .select('summary,facts,pending_turns,turns_since_update')
        .eq('user_id', userId)
        .maybeSingle();

      const current: GemMemory = {
        summary: typeof data?.summary === 'string' ? data.summary : '',
        facts: Array.isArray(data?.facts) ? data.facts : [],
      };
      const pending: PendingTurn[] = Array.isArray(data?.pending_turns) ? data.pending_turns : [];
      const turn: PendingTurn = {
        u: userMessage.slice(0, MAX_TURN_CHARS),
        a: assistantMessage.slice(0, MAX_TURN_CHARS),
      };
      const nextPending = [...pending, turn];
      const nextCount = (Number(data?.turns_since_update) || 0) + 1;

      if (nextCount < UPDATE_THRESHOLD) {
        await supabase.from('gem_memory').upsert({
          user_id: userId,
          summary: current.summary,
          facts: current.facts,
          pending_turns: nextPending,
          turns_since_update: nextCount,
          updated_at: new Date().toISOString(),
        });
        return;
      }

      const updated = await this.summarize(current, nextPending);
      await supabase.from('gem_memory').upsert({
        user_id: userId,
        summary: updated.summary,
        facts: updated.facts,
        pending_turns: [],
        turns_since_update: 0,
        updated_at: new Date().toISOString(),
      });
    } catch {
      // Memory is best-effort; never surface failures into the chat flow.
    }
  }
}

export const gemMemoryService = new GemMemoryService();
```

- [ ] **Step 4: Run** `npx jest --runInBand --forceExit src/services/__tests__/gemMemoryService.test.ts` → PASS (4 tests).
- [ ] **Step 5: Commit**

```bash
git add src/services/gemMemoryService.ts src/services/__tests__/gemMemoryService.test.ts
git commit -m "feat(chat): gemMemoryService — rolling cross-session stylist memory

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 9: Wire memory into the chat screen

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx` (two edits inside `sendChatMessage`, ~lines 2060 and ~2109)

**Interfaces:**
- Consumes: `gemMemoryService` (Task 8). `plainText` (tag-stripped reply) and `trimmed` (user message) already exist in scope at the injection points.

- [ ] **Step 1: Import** — add to the service imports block: `import { gemMemoryService } from '../../services/gemMemoryService';`

- [ ] **Step 2: Fetch memory in parallel with the wardrobe summary.** Replace (at ~line 2060):

```ts
      const wardrobeSummary = user?.id
        ? await wardrobeContextService.getSummary(user.id).catch(() => null)
        : null;
```

with:

```ts
      const [wardrobeSummary, gemMemory] = await Promise.all([
        user?.id ? wardrobeContextService.getSummary(user.id).catch(() => null) : null,
        user?.id ? gemMemoryService.getMemory(user.id).catch(() => null) : null,
      ]);
```

and add `gemMemoryService.formatForContext(gemMemory),` as the line directly after `personalizationProfile.summary,` in the `fullContext` array.

- [ ] **Step 3: Record the exchange after a successful reply.** Directly after the existing line `const assistantSummary = buildIntentSummary(assistantIntent);` (~line 2113), add:

```ts
      if (user?.id && plainText) {
        void gemMemoryService.recordExchange(user.id, trimmed, plainText);
      }
```

- [ ] **Step 4: Verify.** `npx tsc --noEmit 2>&1 | grep GeminiChatScreen` → empty. Live (simulator, signed in): tell Gem "I only wear black and my size is M", send 4+ messages, then check `select summary, facts from gem_memory;` via MCP `execute_sql` — summary/facts populated. Kill and reopen the app, ask "what do you remember about me?" — Gem answers with the stored preferences.
- [ ] **Step 5: Commit**

```bash
git add src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): Gem reads and updates cross-session memory

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 10: Loading copy helper + skeleton components

**Files:**
- Create: `src/features/chat/loadingCopy.ts`
- Create: `src/features/chat/components/GemStatusIndicator.tsx`
- Create: `src/features/chat/components/SkeletonOutfitCard.tsx`
- Test: `src/features/chat/__tests__/loadingCopy.test.ts`

**Interfaces:**
- Consumes: `ExpectedResponseKind` from `./types` (values: `'regular' | 'outfit' | 'weekly_plan' | 'search'`); pipeline stages `'strategy' | 'selection' | 'critique'`.
- Produces (Task 11 consumes): `statusCopyFor(kind, elapsedMs, stage?)`; `<GemStatusIndicator kind={...} stage={...} />`; `<SkeletonOutfitCard />`.

- [ ] **Step 1: Failing test**

```ts
// src/features/chat/__tests__/loadingCopy.test.ts
import { statusCopyFor } from '../loadingCopy';

describe('statusCopyFor', () => {
  it('escalates regular copy over time', () => {
    expect(statusCopyFor('regular', 0)).toBe('Gem is thinking...');
    expect(statusCopyFor('regular', 6000)).toBe('Still thinking — good style takes a second...');
  });

  it('walks outfit copy through three phases', () => {
    expect(statusCopyFor('outfit', 0)).toBe('Styling your look...');
    expect(statusCopyFor('outfit', 5000)).toBe('Choosing pieces that work together...');
    expect(statusCopyFor('outfit', 10000)).toBe('Almost there — finishing your look...');
  });

  it('maps weekly stages regardless of elapsed time', () => {
    expect(statusCopyFor('weekly_plan', 0, 'strategy')).toBe('Analyzing your wardrobe...');
    expect(statusCopyFor('weekly_plan', 99999, 'selection')).toBe('Selecting outfits for each day...');
    expect(statusCopyFor('weekly_plan', 0, 'critique')).toBe('Quality-checking the week...');
  });

  it('covers search', () => {
    expect(statusCopyFor('search', 0)).toBe('Finding real products...');
  });
});
```

Run: `npx jest --runInBand --forceExit src/features/chat/__tests__/loadingCopy.test.ts` → FAIL.

- [ ] **Step 2: Implement the helper**

```ts
// src/features/chat/loadingCopy.ts
import type { ExpectedResponseKind } from './types';

export type WeeklyStage = 'strategy' | 'selection' | 'critique';

export function statusCopyFor(
  kind: ExpectedResponseKind,
  elapsedMs: number,
  stage?: WeeklyStage | null,
): string {
  if (kind === 'weekly_plan') {
    if (stage === 'selection') return 'Selecting outfits for each day...';
    if (stage === 'critique') return 'Quality-checking the week...';
    return 'Analyzing your wardrobe...';
  }
  if (kind === 'outfit') {
    if (elapsedMs >= 9000) return 'Almost there — finishing your look...';
    if (elapsedMs >= 4500) return 'Choosing pieces that work together...';
    return 'Styling your look...';
  }
  if (kind === 'search') return 'Finding real products...';
  if (elapsedMs >= 5000) return 'Still thinking — good style takes a second...';
  return 'Gem is thinking...';
}
```

Run the test → PASS.

- [ ] **Step 3: Status indicator component** (kind icon + live-updating copy; mirrors the visual language of the existing `streamingStatusWrapper` pill):

```tsx
// src/features/chat/components/GemStatusIndicator.tsx
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import type { ExpectedResponseKind } from '../types';
import { statusCopyFor, WeeklyStage } from '../loadingCopy';

interface GemStatusIndicatorProps {
  kind: ExpectedResponseKind;
  stage?: WeeklyStage | null;
}

const GemStatusIndicator: React.FC<GemStatusIndicatorProps> = ({ kind, stage }) => {
  const startedAt = useRef(Date.now());
  const [copy, setCopy] = useState(() => statusCopyFor(kind, 0, stage));
  const pulse = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    setCopy(statusCopyFor(kind, Date.now() - startedAt.current, stage));
    const interval = setInterval(() => {
      setCopy(statusCopyFor(kind, Date.now() - startedAt.current, stage));
    }, 1000);
    return () => clearInterval(interval);
  }, [kind, stage]);

  return (
    <View style={styles.wrapper}>
      <Animated.View style={{ opacity: pulse }}>
        <Sparkles size={14} color={colors.primary ?? '#7C3AED'} />
      </Animated.View>
      <Text style={styles.text}>{copy}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  text: { color: '#6B7280', fontSize: 13, fontWeight: '600' },
  wrapper: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#F3F4F6',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});

export default GemStatusIndicator;
```

(If `colors.primary` doesn't exist in `src/constants/colors`, use the literal `'#7C3AED'` — check with `grep -n "primary" src/constants/colors.ts`.)

- [ ] **Step 4: Skeleton outfit card** (shape mirrors the outfit collage: hero block left, 2×2 item tiles right, two text lines; same pulse idiom as `SkeletonResultCard`):

```tsx
// src/features/chat/components/SkeletonOutfitCard.tsx
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

/** Collage-shaped shimmer shown while Gem assembles an outfit. */
const SkeletonOutfitCard: React.FC = () => {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={[styles.card, { opacity: pulse }]}>
      <View style={styles.row}>
        <View style={styles.hero} />
        <View style={styles.grid}>
          {[0, 1, 2, 3].map(index => (
            <View key={index} style={styles.tile} />
          ))}
        </View>
      </View>
      <View style={styles.lineWide} />
      <View style={styles.lineNarrow} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    gap: 10,
    marginHorizontal: 16,
    marginVertical: 6,
    maxWidth: 300,
    padding: 14,
  },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hero: { backgroundColor: '#E5E7EB', borderRadius: 12, height: 128, width: 96 },
  lineNarrow: { backgroundColor: '#E5E7EB', borderRadius: 4, height: 12, width: '40%' },
  lineWide: { backgroundColor: '#E5E7EB', borderRadius: 4, height: 12, width: '75%' },
  row: { flexDirection: 'row', gap: 12 },
  tile: { backgroundColor: '#E5E7EB', borderRadius: 10, height: 56, width: 56 },
});

export default SkeletonOutfitCard;
```

- [ ] **Step 5:** `npx tsc --noEmit 2>&1 | grep -E "loadingCopy|GemStatusIndicator|SkeletonOutfitCard"` → empty. Commit:

```bash
git add src/features/chat/loadingCopy.ts src/features/chat/components/GemStatusIndicator.tsx src/features/chat/components/SkeletonOutfitCard.tsx src/features/chat/__tests__/loadingCopy.test.ts
git commit -m "feat(chat): kind-aware loading copy, status indicator, outfit skeleton

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 11: Wire intelligent loading states into the chat screen

**Files:**
- Modify: `src/features/chat/GeminiChatScreen.tsx` — the `streamingStatus` state (~line 780), footer renderer (~lines 1033–1049), `sendChatMessage` status set/clear points (~lines 2035, 2089–2099, 2102), weekly pipeline `onStageChange` (~line 2876).

**Interfaces:**
- Consumes: `GemStatusIndicator`, `SkeletonOutfitCard`, `WeeklyStage` (Task 10); `expectedResponseKind` already computed in `sendChatMessage`.
- Produces: `loadingState: { kind: ExpectedResponseKind; stage?: WeeklyStage | null } | null` replaces the string `streamingStatus`.

- [ ] **Step 1: Replace the state.** Change `const [streamingStatus, setStreamingStatus] = useState<string | null>(null);` to:

```ts
  const [loadingState, setLoadingState] = useState<{
    kind: import('./types').ExpectedResponseKind;
    stage?: import('./loadingCopy').WeeklyStage | null;
  } | null>(null);
```

Add imports: `import GemStatusIndicator from './components/GemStatusIndicator';` and `import SkeletonOutfitCard from './components/SkeletonOutfitCard';`.

- [ ] **Step 2: Footer renderer.** Replace the `if (streamingStatus) { ... }` block (~1033–1044) with:

```tsx
    if (loadingState) {
      return () => (
        <View>
          <GemStatusIndicator kind={loadingState.kind} stage={loadingState.stage} />
          {(loadingState.kind === 'outfit' || loadingState.kind === 'weekly_plan') && <SkeletonOutfitCard />}
          {loadingState.kind === 'weekly_plan' && <SkeletonOutfitCard />}
        </View>
      );
    }
```

Keep the `if (isTyping) return () => <TypingIndicator />;` fallback below it, and update the memo dependency array from `[isTyping, messages, streamingStatus]` to `[isTyping, messages, loadingState]`.

- [ ] **Step 3: Set/clear in `sendChatMessage`.** Replace `setStreamingStatus(expectedResponseKind === 'outfit' || ... : null)` (~line 2035) with `setLoadingState({ kind: expectedResponseKind });`. In the streaming `onChunk` callback (~2089), suppress bubble updates for card-bound kinds and clear the indicator on first token for text kinds:

```ts
        (_chunk, accumulated) => {
          if (expectedResponseKind === 'outfit' || expectedResponseKind === 'weekly_plan') return;
          setLoadingState(null);
          setMessages(prev =>
            prev.map(msg =>
              msg.id === assistantMessageId
                ? { ...msg, text: accumulated }
                : msg
            )
          );
          requestAnimationFrame(() => scrollToBottom(false));
        }
```

Replace `setStreamingStatus(null)` (~line 2103) with `setLoadingState(null);` and add `setLoadingState(null);` inside the surrounding `catch` and any early-return error path of `sendChatMessage` (search the function for `setIsTyping(false)` — each occurrence gets a paired `setLoadingState(null)`).

- [ ] **Step 4: Weekly pipeline stages.** In the weekly flow's `onStageChange` (~2876) add stage forwarding before the existing label logic: `setLoadingState({ kind: 'weekly_plan', stage: stage === 'selection' || stage === 'critique' ? stage : 'strategy' });` and add `setLoadingState(null);` next to each `setIsTyping(false)` in that flow (success, fallback, and catch paths). The existing message-text stage labels can stay (they render inside the placeholder bubble; the footer indicator complements them).

- [ ] **Step 5: Verify.** `npx tsc --noEmit 2>&1 | grep GeminiChatScreen` → empty. `grep -n "streamingStatus" src/features/chat/GeminiChatScreen.tsx` → no remaining references (styles `streamingStatusWrapper`/`streamingStatusText` may be deleted if now unused). Live checks (simulator): "hey gem" → thinking pill replaced by streaming text within ~1s; "give me one outfit for tonight" → status pill + outfit skeleton → collage card; weekly plan button → stage copy advances through analyze/select/quality-check with skeletons; search → existing skeleton grid unchanged.
- [ ] **Step 6: Commit**

```bash
git add src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(chat): response-kind-aware loading states and skeletons

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 13: `lens-image-search` edge function

**Files:**
- Create: `supabase/functions/lens-image-search/index.ts`

**Why Google Lens, not `google_reverse_image`:** the reverse-image engine returns *webpages that contain the image*. Lens with `type=products` returns *purchasable product matches* with `price {value, extracted_value, currency}`, `source` (merchant), `link` (source item URL), `thumbnail`, `in_stock`, `rating`, `reviews` — exactly the fields the app's `SearchResult` cards already render. SerpAPI key is already a server secret (`SERP_API_KEYS`, comma-separated pool — same resolution order as `fashion-search/index.ts:173-175`).

**Interfaces:**
- Consumes: SerpAPI `engine=google_lens&url=<public image url>&type=products` (fallback second call with `type=visual_matches` when products yields < 4 items).
- Produces: `POST { imageUrl: string, limit?: number }` → `{ success: true, data: { items: UnifiedItem[] } }`, where each item matches the shape `mapFashionSearchResults` (src/services/search/SerpAPISearchService.ts) already consumes: `{ title, price, priceNumeric, image, url, merchant, source: 'google_lens', provider: 'serpapi', rating, reviewCount }`.

- [ ] **Step 1: Implement the function**

```ts
// supabase/functions/lens-image-search/index.ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);

  try {
    const apiKey = pickSerpApiKey();
    const body = await req.json().catch(() => ({}));
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const limit = Math.max(1, Math.min(Number(body.limit) || 24, 40));
    if (!/^https:\/\//.test(imageUrl)) {
      return json({ success: false, error: 'imageUrl must be a public https URL' }, 400);
    }

    let matches = await lensSearch(apiKey, imageUrl, 'products');
    if (matches.length < 4) {
      const broader = await lensSearch(apiKey, imageUrl, 'visual_matches');
      const seen = new Set(matches.map((m) => m.link));
      matches = [...matches, ...broader.filter((m) => m.link && !seen.has(m.link))];
    }

    const items = matches.slice(0, limit).map((match) => ({
      title: match.title || '',
      price: match.price?.value || null,
      priceNumeric: typeof match.price?.extracted_value === 'number' ? match.price.extracted_value : null,
      image: match.thumbnail || match.image?.link || match.image || null,
      url: match.link || '',
      merchant: match.source || '',
      source: 'google_lens',
      provider: 'serpapi',
      rating: typeof match.rating === 'number' ? match.rating : null,
      reviewCount: typeof match.reviews === 'number' ? match.reviews : null,
      inStock: typeof match.in_stock === 'boolean' ? match.in_stock : null,
    })).filter((item) => item.url && item.image);

    return json({ success: true, data: { items } });
  } catch (error) {
    console.error('lens-image-search failed:', error);
    return json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});

async function lensSearch(apiKey: string, imageUrl: string, type: 'products' | 'visual_matches') {
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_lens');
  url.searchParams.set('url', imageUrl);
  url.searchParams.set('type', type);
  url.searchParams.set('api_key', apiKey);
  const response = await fetch(url.toString());
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('SerpAPI lens error:', response.status, detail.slice(0, 300));
    return [];
  }
  const payload = await response.json();
  return Array.isArray(payload?.visual_matches) ? payload.visual_matches : [];
}

function pickSerpApiKey(): string {
  const pool = (Deno.env.get('SERP_API_KEYS') || Deno.env.get('SERP_API_KEY') || Deno.env.get('SERPAPI_KEY') || '')
    .split(',').map((key) => key.trim()).filter(Boolean);
  if (!pool.length) throw new Error('SERP_API_KEYS is not configured');
  return pool[Math.floor(Math.random() * pool.length)];
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
```

- [ ] **Step 2: Deploy** via MCP `deploy_edge_function` (name `lens-image-search`, `verify_jwt: true`).

- [ ] **Step 3: E2E with a known-good public test image** (extend `scripts/chat-proxy-e2e.mjs` with one more check inside the signed-in block, before the `finally`):

```js
  // 4. Reverse image search returns shoppable matches with links
  const lens = await fetch(`${url}/functions/v1/lens-image-search`, {
    method: 'POST', headers,
    body: JSON.stringify({ imageUrl: 'https://i.imgur.com/HBrB8p0.jpeg', limit: 10 }),
  });
  const lensBody = await lens.json();
  const items = lensBody?.data?.items ?? [];
  check('lens returns items', lens.status === 200 && items.length >= 3, `${items.length} items`);
  check('lens items have url+image+title', items.slice(0, 3).every(i => i.url && i.image && i.title));
```

Run: `node scripts/chat-proxy-e2e.mjs` → all PASS (now 7 checks).

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/lens-image-search/index.ts scripts/chat-proxy-e2e.mjs
git commit -m "feat(search): lens-image-search edge function — shoppable reverse image search

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 14: `reverseImageSearchService` (client)

**Files:**
- Create: `src/services/reverseImageSearchService.ts`
- Test: `src/services/__tests__/reverseImageSearchService.test.ts`

**Interfaces:**
- Consumes: `supabase.storage.from('search-images')` (public bucket, exists — see `searchItemToWardrobeService.ts:341-368` for the working upload idiom); `lens-image-search` (Task 13); `mapFashionSearchResults(items, query)` exported from `src/services/search/SerpAPISearchService.ts`.
- Produces (Task 15 consumes): `reverseImageSearchService.searchByImageUri(localUri: string, userId: string | null): Promise<{ results: SearchResult[]; uploadedImageUrl: string }>` — throws `Error` with user-presentable message on failure.

- [ ] **Step 1: Failing test**

```ts
// src/services/__tests__/reverseImageSearchService.test.ts
const mockInvoke = jest.fn();
const mockUpload = jest.fn(async () => ({ data: { path: 'u1/img.jpg' }, error: null }));
const mockGetPublicUrl = jest.fn(() => ({ data: { publicUrl: 'https://x.supabase.co/storage/v1/object/public/search-images/u1/img.jpg' } }));
jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
    storage: { from: () => ({ upload: mockUpload, getPublicUrl: mockGetPublicUrl }) },
  },
}));
jest.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: jest.fn(async () => 'aGVsbG8='), // base64
  EncodingType: { Base64: 'base64' },
}));

import { reverseImageSearchService } from '../reverseImageSearchService';

describe('reverseImageSearchService', () => {
  beforeEach(() => { mockInvoke.mockReset(); });

  it('uploads the image and maps lens items to SearchResults', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: { success: true, data: { items: [
        { title: 'Black bomber jacket', price: '$79', priceNumeric: 79, image: 'https://img', url: 'https://shop/item', merchant: 'ASOS', source: 'google_lens', provider: 'serpapi', rating: 4.4, reviewCount: 120 },
      ] } },
      error: null,
    });
    const { results, uploadedImageUrl } = await reverseImageSearchService.searchByImageUri('file:///photo.jpg', 'u1');
    expect(uploadedImageUrl).toContain('search-images');
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Black bomber jacket');
    expect(results[0].url).toBe('https://shop/item');
    expect(results[0].merchant).toBe('ASOS');
    expect(mockInvoke).toHaveBeenCalledWith('lens-image-search', expect.objectContaining({
      body: expect.objectContaining({ imageUrl: expect.stringContaining('search-images') }),
    }));
  });

  it('throws a friendly error when the function fails', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    await expect(reverseImageSearchService.searchByImageUri('file:///p.jpg', 'u1'))
      .rejects.toThrow(/couldn.t search|failed/i);
  });
});
```

Run: `npx jest --runInBand --forceExit src/services/__tests__/reverseImageSearchService.test.ts` → FAIL (module not found).

- [ ] **Step 2: Implement**

```ts
// src/services/reverseImageSearchService.ts
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '../lib/supabase';
import { mapFashionSearchResults } from './search/SerpAPISearchService';
import type { SearchResult } from './search/GoogleSearchService';

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = globalThis.atob
    ? globalThis.atob(base64)
    : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

class ReverseImageSearchService {
  /** Upload a local photo to the public search-images bucket and find
   *  shoppable matches via Google Lens. */
  async searchByImageUri(
    localUri: string,
    userId: string | null,
  ): Promise<{ results: SearchResult[]; uploadedImageUrl: string }> {
    const base64 = await FileSystem.readAsStringAsync(localUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const bytes = base64ToUint8Array(base64);
    const fileName = `${userId || 'anon'}/reverse-${Date.now()}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from('search-images')
      .upload(fileName, bytes, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
    if (uploadError) {
      throw new Error("We couldn't upload that photo. Please try again.");
    }

    const { data: publicUrlData } = supabase.storage
      .from('search-images')
      .getPublicUrl(fileName);
    const uploadedImageUrl = publicUrlData.publicUrl;

    const { data, error } = await supabase.functions.invoke('lens-image-search', {
      body: { imageUrl: uploadedImageUrl, limit: 24 },
    });
    if (error || !data || data.success === false) {
      throw new Error("We couldn't search with that image. Please try another photo.");
    }

    const items = Array.isArray(data?.data?.items) ? data.data.items : [];
    return {
      results: mapFashionSearchResults(items, 'reverse image search'),
      uploadedImageUrl,
    };
  }
}

export const reverseImageSearchService = new ReverseImageSearchService();
```

- [ ] **Step 3: Run** the test → PASS (2 tests). Note: if `mapFashionSearchResults` drops `merchant`, check its mapping (it reads `item.merchant` — Task 13's item shape provides it).
- [ ] **Step 4: Commit**

```bash
git add src/services/reverseImageSearchService.ts src/services/__tests__/reverseImageSearchService.test.ts
git commit -m "feat(search): client reverse-image search service (upload + lens + map)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 15: Entry points — Search tab camera + chat "find this exact item"

**Files:**
- Modify: `src/components/screens/SearchScreen.tsx` (715 lines; has NO image affordance today)
- Modify: `src/features/chat/GeminiChatScreen.tsx` (attachment flow)

**Interfaces:**
- Consumes: `reverseImageSearchService.searchByImageUri` (Task 14); `expo-image-picker` (already an app dependency, used by the chat screen); existing results rendering (`VisualResultCard` grid + `ProductPreviewModal`) — the mapped `SearchResult[]` slots straight in, and tapping a card already opens the modal with the outbound merchant link.

- [ ] **Step 1: SearchScreen camera entry.** Add a camera icon button inside the search bar row (match the existing icon styling — read the search-bar JSX first). On press, show an alert-sheet: Take Photo / Choose from Library (mirror the chat screen's `ImagePicker` usage — `grep -n "ImagePicker" src/features/chat/GeminiChatScreen.tsx` for the exact option idiom, use `quality: 0.7` to keep uploads small). Then:

```ts
const handleImageSearch = useCallback(async (source: 'camera' | 'library') => {
  const picker = source === 'camera'
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (picker.canceled || !picker.assets?.[0]?.uri) return;

  setIsSearching(true);            // reuse the screen's existing loading flag
  setQueryImageUri(picker.assets[0].uri);  // new state: shows the photo chip above results
  try {
    const { results } = await reverseImageSearchService.searchByImageUri(
      picker.assets[0].uri,
      user?.id ?? null,
    );
    setResults(results);           // reuse the screen's existing results state setter
  } catch (error) {
    Alert.alert('Image search', error instanceof Error ? error.message : 'Please try again.');
  } finally {
    setIsSearching(false);
  }
}, [user?.id]);
```

Add a small header chip above the grid when `queryImageUri` is set: the photo as a 44×44 rounded `Image`, "Matches for your photo" label, and an ✕ that clears `queryImageUri` + results. (Adapt state names to the screen's actual ones — read the screen's search submit handler and reuse its state; do not invent a parallel results pipeline.)

- [ ] **Step 2: Chat entry.** In the chat attachment flow, after vision analysis completes, the attached-item response already renders outfit ideas. Add one action chip "Find this exact item" next to the existing attachment actions (locate with `grep -n "visionAnalysis\|imageAttachment" src/features/chat/GeminiChatScreen.tsx`): on press, call `reverseImageSearchService.searchByImageUri(attachment.uri, user?.id)` and set the results onto the message (`searchResults`, `visibleSearchResultCount`, `resultPresentation: 'visual_grid'` — same fields the auto-search path sets at ~line 2052), so matches render as the standard tappable product grid inside the chat.

- [ ] **Step 3: Verify.** `npx tsc --noEmit 2>&1 | grep -E "SearchScreen|GeminiChatScreen|reverseImageSearchService"` → empty. Live (simulator, signed in): Search tab → camera icon → pick a clothing photo → grid of product matches; tap one → ProductPreviewModal → "View" opens the merchant page. Chat → attach photo → "Find this exact item" → grid in chat.
- [ ] **Step 4: Commit**

```bash
git add src/components/screens/SearchScreen.tsx src/features/chat/GeminiChatScreen.tsx
git commit -m "feat(search): reverse image search entry points in Search tab and chat

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 12: Full verification + docs

- [ ] **Step 1:** `npx jest --runInBand --forceExit src/features/chat src/services` → all PASS.
- [ ] **Step 2:** `npx tsc --noEmit 2>&1 | grep -E "GeminiService|GeminiChatScreen|gemMemoryService|visionAnalysisService|loadingCopy|sseParser|ServiceConfig|validateEnvironment"` → empty.
- [ ] **Step 3:** `node scripts/chat-proxy-e2e.mjs` → 7× PASS (includes the two lens-image-search checks from Task 13).
- [ ] **Step 4:** Key-removal audit: `grep -rn "GEMINI_API_KEY\|GOOGLE_GEMINI\|GoogleGenAI\|GoogleGenerativeAI" src/ | grep -v "import type"` → empty.
- [ ] **Step 5:** Update `.claude/CLAUDE.md` active Edge Functions list: add `gemini-chat` and `lens-image-search`. One-line note in `docs/ACTIVE_APP_CONTEXT.md` if it lists functions.
- [ ] **Step 6:** Device pass (requires `npx expo run:ios --device` only if native deps changed — they did NOT in this plan; Metro/TestFlight JS update suffices): streaming feel, memory recall after app restart, vision attach, chat while signed out shows the sign-in message.
- [ ] **Step 7:** Final commit of any doc changes; report which manual steps remain (key rotation runbook in Task 6 Step 7).

---

## Self-Review Notes

- **Coverage:** streaming (T1–T3), key removal (T4–T6 incl. vision + rotation), memory (T7–T9), loading states (T10–T11), verification (T12). All four requested features have tasks.
- **Types:** `GemMemory`, `WeeklyStage`, `statusCopyFor`, `createSseAccumulator`, `callProxy` signatures are used consistently across tasks; `runPromptWithRetry` and `callGemini` deliberately keep their existing signatures so no caller changes.
- **Known risks recorded:** `expo/fetch` jest resolution (mocked explicitly in T3/T5); `colors.primary` existence (grep instruction in T10); pre-existing tsc noise (grep-gated verification); old builds keep working through the proxy after key rotation, pre-proxy builds intentionally lose direct access.
