# OpenAI Avatar Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace only the active avatar image-generation call with `gpt-image-2` at `1024x1536` medium quality.

**Architecture:** Add a testable OpenAI Images API adapter beside the active Edge Function, then call it once from the existing `create_avatar` branch. Preserve Gemini source analysis, Supabase storage, database writes, and all try-on generation paths; remove post-generation scoring retries from avatar creation.

**Tech Stack:** Supabase Edge Functions, Deno/TypeScript, OpenAI Images API, Jest

---

### Task 1: OpenAI avatar adapter

**Files:**
- Create: `supabase/functions/gemini-virtual-tryon/openai-avatar.ts`
- Create: `supabase/functions/gemini-virtual-tryon/openai-avatar.test.ts`

- [ ] Write failing tests for defaults, multipart request fields, multiple image inputs, response parsing, and API errors.
- [ ] Run the focused test and verify it fails because the adapter does not exist.
- [ ] Implement the minimal adapter using `fetch` and `FormData`.
- [ ] Run the focused test and verify it passes.

### Task 2: Wire only `create_avatar`

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts`
- Modify: `supabase/functions/gemini-virtual-tryon/tryon-helpers.test.ts`
- Modify: `src/services/virtualTryOnService.ts`

- [ ] Add a failing source assertion that avatar generation uses the OpenAI adapter while try-on model defaults remain Gemini.
- [ ] Run the assertion and verify the expected failure.
- [ ] Replace the avatar-generation loop with one OpenAI adapter call and record provider/model/size/quality metadata.
- [ ] Update client-facing provider-neutral log and error wording.
- [ ] Run focused tests and TypeScript checks.

### Task 3: Configure and deploy

**Files:**
- Deploy: `supabase/functions/gemini-virtual-tryon`

- [ ] Set `OPENAI_API_KEY` from the existing local server-side key without printing it.
- [ ] Deploy the updated function.
- [ ] Confirm the deployed secret name and function deployment state.
- [ ] Run an authenticated avatar-creation smoke test when a test user session is available.
