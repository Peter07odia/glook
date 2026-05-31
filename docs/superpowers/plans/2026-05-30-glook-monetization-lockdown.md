# Glook Monetization Lockdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the confirmed revenue bypasses (users self-upgrading to Pro and self-granting credits), then enforce credit limits on the paid AI features that currently run unlimited (videos, variations), and rate-limit the free support features so abuse can't run up the Gemini/search bill.

**Architecture:** Three phases ordered by urgency. Phase 1 is pure SQL (locks the open doors on the live DB). Phase 2 wires up credit-consumption helpers that already exist in `_shared/subscription.ts` into the edge functions that skip them, and adds the missing `variation_credits` columns. Phase 3 adds a shared per-user rate limiter for the free-but-paid support functions. Phases 1→2 have a hard dependency (Phase 2 variation gating needs the columns added in Phase 1's schema task).

**Tech Stack:** Supabase Postgres (RLS, column grants), Deno edge functions (TypeScript), Deno test runner. Migrations live in `supabase/migrations/` named `YYYYMMDDHHMMSS_name.sql`.

---

## Context every implementer must know

**Confirmed by live DB inspection on 2026-05-30:**

1. **#3 — Self-upgrade to Pro is live.** `profiles` has RLS on with an own-row UPDATE policy, BUT `authenticated` and `anon` hold table-wide column `UPDATE` grants covering `subscription_tier`, `is_premium`, `subscription_source`, etc. RLS gates *rows*; column grants gate *columns*. Both open = any user can `PATCH /rest/v1/profiles?id=eq.<self>` with `{"subscription_tier":"pro"}`.

2. **#4 — Self-grant credits is live.** `usage_balances` has RLS on, but its policy is `cmd=ALL` with `USING/WITH CHECK (auth.uid() = user_id)` — so users can INSERT/UPDATE/DELETE their *own* credit rows. Plus `anon`/`authenticated` hold table-wide UPDATE on `tryon_credits_total`, `video_credits_total`, etc.

3. **#8 — Avatar policies too loose.** `user_avatars` has redundant `Allow avatar updates` (`auth.uid() IS NULL` bypass) and `Allow avatar inserts` (`WITH CHECK (true)`) policies on top of correct owner-scoped ones and a service_role policy.

4. **Schema gap:** `usage_balances` has `tryon_credits_*` and `video_credits_*` columns but **NO `variation_credits_*` columns**, even though `_shared/subscription.ts:44-48` references them. `consumeVariationCredit` would crash today.

5. **Enforcement gap:** Of the paid operations, only `gemini-virtual-tryon` operation `virtual_tryon` consumes a credit. These do NOT: `generate_variation` (scene/pose/color), `create_avatar`, `veo-video-generation`, `fashion-search`, `item-flat-lay-conversion`, `garment-detection`.

6. **Test override:** `ALLOW_UNLIMITED_TRYONS` is a Supabase **secret** (`Deno.env.get` at `gemini-virtual-tryon/index.ts:856`), set by the user during testing. Must be confirmed unset in production. This is config, not code.

**Agreed product rules (from user, 2026-05-30):**

| Operation | Rule | Free | Pro |
|---|---|---|---|
| Try-on (`virtual_tryon`) | credit-gated (already) | 5/mo (10 intro) | 50/mo |
| Variations (`generate_variation`) | Pro-only credit | 0 | 30/mo |
| Videos (`veo` start) | Pro-only credit | 0 | 2/mo |
| Search (`fashion-search`) | free, daily cap; Pro higher | daily cap | higher cap |
| Avatar/flat-lay/garment-detection | free, rate-limited | rate-limited | rate-limited |
| User's own account (peter89odia@gmail.com) | keep Pro | — | yes |

**Tier allowances live in** `src/constants/subscriptions.ts`: Free `monthlyVariationCredits: 0`, Pro `monthlyVariationCredits: 30`, Pro `monthlyVideoCredits: 2`.

**⚠️ NON-NEGOTIABLE for DB tasks:** Every migration in Phase 1 is applied to LIVE PRODUCTION. After writing each migration file, STOP and have the user review the SQL before applying. Do not call `apply_migration` or `supabase db push` without explicit user approval per-migration. RLS/grant mistakes can lock out the running app.

---

## File Structure

**Created:**
- `supabase/migrations/20260530120000_lockdown_profiles_grants.sql` — revoke client write on subscription columns
- `supabase/migrations/20260530120100_lockdown_usage_balances.sql` — credits become service-role-only; add variation columns
- `supabase/migrations/20260530120200_cleanup_avatar_policies.sql` — drop loose avatar policies
- `supabase/functions/_shared/rateLimit.ts` — per-user sliding-window rate limiter (new)
- `supabase/functions/_shared/rateLimit.test.ts` — its tests

**Modified:**
- `supabase/functions/_shared/subscription.ts` — fix #5 (999,999 fallback), confirm variation columns
- `supabase/functions/gemini-virtual-tryon/index.ts:1234` — gate `generate_variation` with variation credit
- `supabase/functions/veo-video-generation/index.ts:165` — gate `handleStart` with video credit
- `supabase/functions/fashion-search/index.ts:372` — apply daily search rate limit
- `supabase/functions/item-flat-lay-conversion/index.ts` — apply rate limit
- `supabase/functions/garment-detection/index.ts` — apply rate limit

**Note on the duplicated subscription file:** there is also `supabase/functions/gemini-virtual-tryon/functions/_shared/subscription.ts` (a vendored copy). Verify which one the function actually imports (`index.ts:14` imports `'../_shared/subscription.ts'`) and edit the imported one. If the vendored copy is dead, note it but don't touch it in this plan.

---

## PHASE 1 — Database Lockdown (stops the money bleed)

### Task 1: Lock down `profiles` subscription columns (#3)

**Files:**
- Create: `supabase/migrations/20260530120000_lockdown_profiles_grants.sql`

**Approach:** Keep the existing own-row RLS UPDATE policy (users still need to edit their display name, preferences, etc.). Remove the *column-level* ability to write subscription/billing fields. Subscription columns become writable only by `service_role` (which bypasses grants), i.e. only from edge functions after real payment verification.

- [ ] **Step 1: Write the migration**

```sql
-- 20260530120000_lockdown_profiles_grants.sql
-- Fix #3: users can currently self-upgrade to Pro via direct PATCH on profiles.
-- RLS gates rows; column grants gate columns. Revoke client write on
-- subscription/billing columns so only service_role (edge functions after
-- payment verification) can change them. Re-grant the safe, user-editable columns.

BEGIN;

-- Remove blanket column write access for client roles.
REVOKE UPDATE ON public.profiles FROM authenticated;
REVOKE UPDATE ON public.profiles FROM anon;
REVOKE INSERT ON public.profiles FROM anon;  -- anon should never insert profiles

-- Re-grant UPDATE only on columns a user legitimately edits about themselves.
-- (Subscription/billing columns deliberately excluded.)
GRANT UPDATE (
  full_name,
  username,
  display_name,
  avatar_url,
  date_of_birth,
  gender,
  phone_number,
  body_measurements,
  clothing_sizes,
  favorite_colors,
  preferred_brands,
  style_preferences,
  notification_preferences,
  privacy_settings,
  security_settings,
  onboarding_completed,
  last_login_at,
  updated_at
) ON public.profiles TO authenticated;

COMMIT;
```

> **NOTE for implementer:** `display_name` may not exist as a column — verify against `information_schema.columns` for `profiles` before applying. Remove any column from the GRANT list that doesn't exist, or the migration errors. Run this check first:
> ```sql
> SELECT column_name FROM information_schema.columns
> WHERE table_schema='public' AND table_name='profiles' ORDER BY ordinal_position;
> ```
> Cross-reference: keep only real, user-editable columns in the GRANT. Exclude `subscription_tier`, `subscription_source`, `subscription_billing_period`, `current_plan_started_at`, `is_premium`, `intro_period_expires_at`, `stripe_customer_id`, `storage_limit_mb`, `storage_used_mb`, `login_count`, `signup_at`, `created_at`, `id`, `email`, `oauth_provider`, `oauth_provider_id`, `subscription_cancel_at_period_end`, `subscription_canceled_at`.

- [ ] **Step 2: STOP — user reviews SQL** (DB write gate). Confirm the column list matches real columns and the exclusions are correct.

- [ ] **Step 3: Apply (user-approved)**

Via MCP: `apply_migration` with name `lockdown_profiles_grants` and the SQL above.
OR user runs: `supabase db push`

- [ ] **Step 4: Verify the door is closed**

Run (via MCP `execute_sql`):
```sql
SELECT grantee, privilege_type, column_name
FROM information_schema.column_privileges
WHERE table_name='profiles' AND grantee IN ('anon','authenticated')
  AND column_name IN ('subscription_tier','is_premium','subscription_source');
```
Expected: **zero rows** (no client write grant on subscription columns).

- [ ] **Step 5: Verify legit edits still work**

```sql
SELECT grantee, column_name FROM information_schema.column_privileges
WHERE table_name='profiles' AND grantee='authenticated'
  AND privilege_type='UPDATE' AND column_name IN ('full_name','avatar_url','onboarding_completed');
```
Expected: 3 rows (these remain editable).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260530120000_lockdown_profiles_grants.sql
git commit -m "fix(security): revoke client write on profiles subscription columns (#3)"
```

---

### Task 2: Lock down `usage_balances` + add variation columns (#4, schema gap)

**Files:**
- Create: `supabase/migrations/20260530120100_lockdown_usage_balances.sql`

**Approach:** Credits are sacred — clients should READ their own balance but never WRITE it. Today the `ALL` policy + column grants let them write. Replace with a SELECT-only client policy; writes happen only via `service_role` in edge functions. Also add the missing `variation_credits_total`/`variation_credits_used` columns so Phase 2 variation gating works.

- [ ] **Step 1: Write the migration**

```sql
-- 20260530120100_lockdown_usage_balances.sql
-- Fix #4: users can currently UPDATE their own credit rows (self-grant unlimited
-- paid features). Make usage_balances read-only for clients; writes only via
-- service_role in edge functions. Also add missing variation_credits columns
-- referenced by _shared/subscription.ts.

BEGIN;

-- 1. Add the missing variation credit columns (referenced in code, absent in DB).
ALTER TABLE public.usage_balances
  ADD COLUMN IF NOT EXISTS variation_credits_total integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS variation_credits_used  integer NOT NULL DEFAULT 0;

-- 2. Remove client write privileges entirely.
REVOKE INSERT, UPDATE, DELETE ON public.usage_balances FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.usage_balances FROM anon;
REVOKE SELECT ON public.usage_balances FROM anon;  -- anon has no balance

-- 3. Replace the over-permissive ALL policy with SELECT-only for owners.
DROP POLICY IF EXISTS "Users manage own usage balances" ON public.usage_balances;
DROP POLICY IF EXISTS "Users can view own usage balances" ON public.usage_balances;

CREATE POLICY "Users can view own usage balances"
  ON public.usage_balances
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- service_role bypasses RLS automatically; no policy needed for edge-function writes.

COMMIT;
```

- [ ] **Step 2: STOP — user reviews SQL** (DB write gate). Key question for user: *does any client code write usage_balances directly?* (It should not — `_shared/subscription.ts` runs server-side with service role. The grep in Step 3 confirms.)

- [ ] **Step 3: Pre-apply safety grep**

Run:
```bash
grep -rn "usage_balances" src/ | grep -iv "\.select\|read\|view\|test\|type" | grep -i "insert\|update\|upsert\|delete"
```
Expected: **no results** (client only reads usage_balances, e.g. `src/hooks/useUsageBalance.ts`). If results appear, surface to user before applying — those writes will start failing.

- [ ] **Step 4: Apply (user-approved)**

Via MCP `apply_migration` name `lockdown_usage_balances`, or `supabase db push`.

- [ ] **Step 5: Verify**

```sql
SELECT cmd, roles, qual FROM pg_policies
WHERE tablename='usage_balances';
```
Expected: one SELECT policy for `{authenticated}` with `(auth.uid() = user_id)`; no ALL/UPDATE/INSERT/DELETE policy.

```sql
SELECT column_name FROM information_schema.columns
WHERE table_name='usage_balances' AND column_name LIKE 'variation%';
```
Expected: `variation_credits_total`, `variation_credits_used`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260530120100_lockdown_usage_balances.sql
git commit -m "fix(security): make usage_balances read-only for clients, add variation columns (#4)"
```

---

### Task 3: Clean up `user_avatars` policies (#8)

**Files:**
- Create: `supabase/migrations/20260530120200_cleanup_avatar_policies.sql`

- [ ] **Step 1: Write the migration**

```sql
-- 20260530120200_cleanup_avatar_policies.sql
-- Fix #8: drop redundant loose policies. Service role already has a dedicated
-- policy; owner-scoped policies already exist. The "auth.uid() IS NULL" and
-- "WITH CHECK (true)" policies only widen access to anon/unauthenticated.

BEGIN;

DROP POLICY IF EXISTS "Allow avatar updates" ON public.user_avatars;  -- auth.uid() IS NULL bypass
DROP POLICY IF EXISTS "Allow avatar inserts" ON public.user_avatars;  -- WITH CHECK (true)
DROP POLICY IF EXISTS "Service role can update avatars" ON public.user_avatars;  -- qual=true duplicate of "Service role can manage all avatars"

-- Remaining (correct) policies are kept:
--   "Service role can manage all avatars"  (auth.role() = 'service_role')
--   "Users can insert own avatars"         (auth.uid() = user_id)
--   "Users can view own avatars"           (auth.uid() = user_id)
--   "Users can update own avatars"         (auth.uid() = user_id)
--   "Users can delete own avatars"         (auth.uid() = user_id)

COMMIT;
```

- [ ] **Step 2: STOP — user reviews SQL** (DB write gate).

- [ ] **Step 3: Apply (user-approved)** via MCP or `supabase db push`.

- [ ] **Step 4: Verify**

```sql
SELECT policyname, cmd, qual, with_check FROM pg_policies
WHERE tablename='user_avatars' ORDER BY policyname;
```
Expected: no policy with `qual='true'` or `auth.uid() IS NULL`; no `with_check='true'` except the service_role one.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260530120200_cleanup_avatar_policies.sql
git commit -m "fix(security): drop redundant permissive user_avatars policies (#8)"
```

---

### Task 4: Restore your own Pro status (post-lockdown)

**Files:** none (one-off data write via service role / MCP).

- [ ] **Step 1: Find your user id**

```sql
SELECT id, email, subscription_tier FROM public.profiles
WHERE email = 'peter89odia@gmail.com';
```

- [ ] **Step 2: STOP — user confirms they want their account on Pro.**

- [ ] **Step 3: Set Pro (user-approved, service-role write)**

```sql
UPDATE public.profiles
SET subscription_tier = 'pro',
    is_premium = true,
    updated_at = now()
WHERE email = 'peter89odia@gmail.com';
```

- [ ] **Step 4: Verify**

```sql
SELECT email, subscription_tier, is_premium FROM public.profiles
WHERE email = 'peter89odia@gmail.com';
```
Expected: `pro`, `true`.

> No commit (data change, not code).

---

### Task 5: Confirm `ALLOW_UNLIMITED_TRYONS` is unset in production

**Files:** none (config verification).

- [ ] **Step 1: Check the secret**

User runs (or implementer asks user to run):
```bash
supabase secrets list --project-ref jiwiclemrwjojoewmcnc | grep -i ALLOW_UNLIMITED
```
Expected: **no output** (secret not set). If present with value `true`, the try-on credit check is being bypassed in production.

- [ ] **Step 2: If set, remove it (user-approved)**

```bash
supabase secrets unset ALLOW_UNLIMITED_TRYONS --project-ref jiwiclemrwjojoewmcnc
```

- [ ] **Step 3: Document** in the plan checklist that the override is confirmed off before launch.

---

## PHASE 2 — Credit Enforcement (videos + variations)

### Task 6: Fix the unlimited-credit fallback (#5)

**Files:**
- Modify: `supabase/functions/_shared/subscription.ts:76-85`
- Test: `supabase/functions/_shared/subscription.test.ts` (create)

**Approach:** Today, no usage row → returns `999_999` credits (effectively unlimited). Gate that behind an explicit env flag so production treats "no row" as zero/error, while local dev can still opt in.

- [ ] **Step 1: Write the failing test**

Create `supabase/functions/_shared/subscription.test.ts`:
```ts
import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { consumeTryOnCredit } from "./subscription.ts";

// Mock supabase client: no usage row found.
function clientWithNoRow() {
  return {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        lte() { return this; },
        gt() { return this; },
        maybeSingle() { return Promise.resolve({ data: null, error: null }); },
        update() { return { eq: () => Promise.resolve({ error: null }) }; },
      };
    },
  };
}

Deno.test("no usage row in production throws NO_USAGE_BALANCE (not unlimited)", async () => {
  // Ensure the test-mode flag is OFF.
  Deno.env.delete("ALLOW_TEST_CREDIT_FALLBACK");
  await assertRejects(
    () => consumeTryOnCredit(clientWithNoRow() as any, "user-123"),
    Error,
    "NO_USAGE_BALANCE",
  );
});

Deno.test("no usage row with test flag returns generous allowance", async () => {
  Deno.env.set("ALLOW_TEST_CREDIT_FALLBACK", "true");
  const res = await consumeTryOnCredit(clientWithNoRow() as any, "user-123");
  assertEquals(res.remainingCredits, 999_999);
  Deno.env.delete("ALLOW_TEST_CREDIT_FALLBACK");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `deno test supabase/functions/_shared/subscription.test.ts --allow-env`
Expected: FAIL — first test gets `999_999` instead of throwing.

- [ ] **Step 3: Edit the fallback in `subscription.ts`**

Replace lines 76-85 (the `if (!usage)` block) with:
```ts
  if (!usage) {
    const allowTestFallback =
      (Deno.env.get('ALLOW_TEST_CREDIT_FALLBACK') || '').toLowerCase() === 'true';
    if (!allowTestFallback) {
      // Production: no balance row means no entitlement. Do not grant credits.
      throw new Error('NO_USAGE_BALANCE');
    }
    return {
      tier: 'unknown',
      field,
      remainingCredits: TEST_MODE_FALLBACK_CREDITS,
      introPeriodActive: false,
      creditsUsed: 0,
      creditsTotal: TEST_MODE_FALLBACK_CREDITS,
    };
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `deno test supabase/functions/_shared/subscription.test.ts --allow-env`
Expected: PASS (both tests).

- [ ] **Step 5: Handle NO_USAGE_BALANCE at the call site**

In `gemini-virtual-tryon/index.ts` around line 1030 (the credit-error mapping block), add a branch so the new error returns a clean 402, alongside the existing `TRYON_LIMIT_EXCEEDED`:
```ts
          } else if (errorMessage === 'NO_USAGE_BALANCE') {
            status = 402;
            userFacingMessage = 'No active plan found. Please subscribe or wait for your plan to activate.';
          }
```

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/_shared/subscription.ts supabase/functions/_shared/subscription.test.ts supabase/functions/gemini-virtual-tryon/index.ts
git commit -m "fix(billing): treat missing usage row as no-entitlement in prod (#5)"
```

---

### Task 7: Gate variations with variation credits

**Files:**
- Modify: `supabase/functions/gemini-virtual-tryon/index.ts:1234` (the `generate_variation` branch)

**Approach:** Mirror the existing `virtual_tryon` credit pattern (reserve before the paid Gemini call; refund on failure). Use `consumeVariationCredit`/`refundVariationCredit` which already exist in `_shared/subscription.ts:154,161`. Respect the same `allowUnlimitedTryOns` override for dev parity.

- [ ] **Step 1: Add the import**

At `index.ts:14`, extend the existing import:
```ts
import {
  consumeTryOnCredit,
  refundTryOnCredit,
  consumeVariationCredit,
  refundVariationCredit,
} from '../_shared/subscription.ts';
```

- [ ] **Step 2: Reserve a variation credit at the top of the `generate_variation` branch**

In the `} else if (operation === 'generate_variation') {` block (line 1234), immediately after the `baseImageUrl` validation (after line 1238) and before `const baseImageBase64 = ...` (line 1240), insert:
```ts
      let variationReservation = null;
      if (allowUnlimitedTryOns) {
        console.log('🧪 ALLOW_UNLIMITED_TRYONS — skipping variation credit');
      } else {
        try {
          variationReservation = await consumeVariationCredit(supabase, userId);
          console.log('✅ Reserved variation credit, remaining:', variationReservation.remainingCredits);
        } catch (creditError) {
          const msg = creditError instanceof Error ? creditError.message : 'VARIATION_CREDIT_ERROR';
          const status = msg === 'VARIATION_LIMIT_EXCEEDED' ? 402
            : msg === 'NO_USAGE_BALANCE' ? 402 : 500;
          const userMsg = status === 402
            ? 'Variations are a Pro feature. Upgrade to change scene, pose, or color.'
            : 'Unable to reserve variation credit. Please try again later.';
          return new Response(JSON.stringify({ success: false, error: msg, message: userMsg }), {
            status,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          });
        }
      }
```

- [ ] **Step 3: Refund on the upload-failure path**

In the same branch, change the existing upload-error throw (line 1272-1274) to refund first:
```ts
      if (uploadError) {
        if (variationReservation) await refundVariationCredit(supabase, variationReservation);
        throw new Error(`Failed to upload variation: ${uploadError.message}`);
      }
```
Also wrap the `callGeminiAPI` call (line 1250) so a Gemini failure refunds: if there's a surrounding try/catch at the function level that returns 500, add a refund there keyed on `variationReservation`. If the outer catch (line 1293+) is shared across operations, add at its top:
```ts
    // (outer catch) refund any reserved variation credit on unexpected failure
    // NOTE: only if variationReservation is in scope; if not, lift its declaration
    // to the function scope alongside `creditReservation` at line 877.
```

> **Implementer note:** `creditReservation` is declared at function scope (line 877) precisely so the outer catch can refund it (line 1296). For symmetry and safety, declare `let variationReservation = null;` at function scope (near line 877) instead of inside the branch, and refund it in the outer catch the same way try-on credits are refunded at 1296-1299. This is the cleaner approach — prefer it.

- [ ] **Step 4: Manual verification (no unit test — requires live Gemini)**

Because this calls real Gemini, verify by reasoning + a smoke test:
- As a **free** user (variation_credits_total=0), calling `generate_variation` should return 402 "Variations are a Pro feature."
- As **Pro** (30 total), it should succeed and increment `variation_credits_used`.

Smoke-test SQL to watch the counter (run before/after a variation in the app):
```sql
SELECT user_id, variation_credits_used, variation_credits_total
FROM usage_balances WHERE user_id = '<your-id>';
```

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/gemini-virtual-tryon/index.ts
git commit -m "feat(billing): gate scene/pose/color variations behind Pro variation credits"
```

---

### Task 8: Gate AI videos with video credits

**Files:**
- Modify: `supabase/functions/veo-video-generation/index.ts` (`handleStart`, ~line 165)

**Approach:** Reserve a video credit in `handleStart` after the ownership check (line 170) and before submitting to Veo (line 212). Refund if the Veo submission fails (line 234). Gate only `start`, never `check` (checking an already-started job must not charge again).

- [ ] **Step 1: Add the import** at the top of `veo-video-generation/index.ts`:
```ts
import { consumeVideoCredit, refundVideoCredit } from '../_shared/subscription.ts';
```

- [ ] **Step 2: Reserve credit in `handleStart`**

After the ownership check block (after line 173, the `if (rowError || !row)` throw) and before `const geminiApiKey = ...` (line 175), insert:
```ts
  const allowUnlimited = (Deno.env.get('ALLOW_UNLIMITED_TRYONS') || '').toLowerCase() === 'true';
  let videoReservation = null;
  if (!allowUnlimited) {
    try {
      videoReservation = await consumeVideoCredit(supabaseAdmin, userId);
    } catch (creditError) {
      const msg = creditError instanceof Error ? creditError.message : 'VIDEO_CREDIT_ERROR';
      const status = (msg === 'VIDEO_LIMIT_EXCEEDED' || msg === 'NO_USAGE_BALANCE') ? 402 : 500;
      const userMsg = status === 402
        ? 'AI videos are a Pro feature. Upgrade or grab a Video Pack to continue.'
        : 'Unable to reserve a video credit. Please try again later.';
      throw createJsonError(userMsg, status, msg);
    }
  }
```

- [ ] **Step 3: Refund on Veo submission failure**

In the `if (!startResp.ok)` block (line 221-235), before the final `throw createJsonError('Veo API error: ...')` (line 234), add:
```ts
    if (videoReservation) await refundVideoCredit(supabaseAdmin, videoReservation);
```

- [ ] **Step 4: Verify gating logic is on `start` only**

Confirm `handleStart` is reached only for `action: 'start'` and `handleCheck` (the poll) does NOT call `consumeVideoCredit`. Grep:
```bash
grep -n "consumeVideoCredit\|handleStart\|handleCheck\|action" supabase/functions/veo-video-generation/index.ts | head
```
Expected: `consumeVideoCredit` appears only inside `handleStart`.

- [ ] **Step 5: Manual smoke test**
- Free user → video start returns 402 "AI videos are a Pro feature."
- Pro user (video_credits_total=2) → succeeds, `video_credits_used` increments; `check` does not increment.

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/veo-video-generation/index.ts
git commit -m "feat(billing): gate AI video generation behind Pro video credits"
```

---

### Task 9: Provision credit columns on plan activation

**Files:**
- Investigate: wherever `usage_balances` rows are created/refreshed (grep below)

**Approach:** Now that variation columns exist and "no row = no credits," ensure rows are *created with the right totals* per tier. The Pro activation path must set `variation_credits_total=30`, `video_credits_total=2`, `tryon_credits_total=50`; Free gets `tryon_credits_total=5` (or 10 intro), zeros elsewhere.

- [ ] **Step 1: Find the provisioning code**

```bash
grep -rn "usage_balances" supabase/functions/ supabase/migrations/ | grep -i "insert\|upsert\|tryon_credits_total\|period_start"
```
Expected: locate the function/trigger/migration that seeds a usage_balances row (e.g. on signup or subscription change).

- [ ] **Step 2: STOP — report findings to user.**

There are two possibilities: (a) provisioning exists → extend it to set `variation_credits_total` from `SUBSCRIPTION_TIERS[tier].monthlyVariationCredits`; (b) no provisioning exists → this is a separate gap requiring its own task (likely tied to the Stripe/Apple activation work in the deferred #1/#6 plan). Decide with user before implementing, because the activation path is entangled with the payment-verification work that was explicitly deferred.

- [ ] **Step 3: (conditional) Implement provisioning extension** per user decision. Defer to the payment-verification plan if activation doesn't exist yet.

---

## PHASE 3 — Rate Limiting (free support features)

### Task 10: Build a shared per-user rate limiter

**Files:**
- Create: `supabase/functions/_shared/rateLimit.ts`
- Test: `supabase/functions/_shared/rateLimit.test.ts`

**Approach:** A Postgres-backed sliding-window counter keyed by `(user_id, bucket)`. Lightweight: one upsert + count. Uses a dedicated `request_log`-style check via a SQL function to stay atomic. For launch simplicity, implement a fixed-window counter in a small table.

- [ ] **Step 1: Add the rate-limit table migration**

Create `supabase/migrations/20260530120300_create_rate_limit_table.sql`:
```sql
-- Fixed-window per-user rate limiting for free-but-paid edge functions.
BEGIN;

CREATE TABLE IF NOT EXISTS public.edge_rate_limits (
  user_id uuid NOT NULL,
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, bucket, window_start)
);

ALTER TABLE public.edge_rate_limits ENABLE ROW LEVEL SECURITY;
-- No client policies: only service_role (edge functions) touches this table.

-- Atomic increment-and-return for a fixed window.
CREATE OR REPLACE FUNCTION public.bump_rate_limit(
  p_user_id uuid,
  p_bucket text,
  p_window_seconds integer
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window timestamptz;
  v_count integer;
BEGIN
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  INSERT INTO public.edge_rate_limits (user_id, bucket, window_start, count)
  VALUES (p_user_id, p_bucket, v_window, 1)
  ON CONFLICT (user_id, bucket, window_start)
  DO UPDATE SET count = public.edge_rate_limits.count + 1
  RETURNING count INTO v_count;
  RETURN v_count;
END;
$$;

-- Only service_role may execute (edge functions). Revoke from anon/authenticated.
REVOKE EXECUTE ON FUNCTION public.bump_rate_limit(uuid, text, integer) FROM PUBLIC;

COMMIT;
```

- [ ] **Step 2: STOP — user reviews SQL** (DB write gate).

- [ ] **Step 3: Apply (user-approved).**

- [ ] **Step 4: Write the failing test**

Create `supabase/functions/_shared/rateLimit.test.ts`:
```ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { checkRateLimit } from "./rateLimit.ts";

function fakeClient(seq: number[]) {
  let i = 0;
  return {
    rpc(_fn: string, _args: unknown) {
      return Promise.resolve({ data: seq[i++], error: null });
    },
  };
}

Deno.test("allows under the limit", async () => {
  const res = await checkRateLimit(fakeClient([1]) as any, "u1", "search", 5, 86400);
  assertEquals(res.allowed, true);
});

Deno.test("blocks at the limit", async () => {
  const res = await checkRateLimit(fakeClient([6]) as any, "u1", "search", 5, 86400);
  assertEquals(res.allowed, false);
});
```

- [ ] **Step 5: Run test to verify it fails**

Run: `deno test supabase/functions/_shared/rateLimit.test.ts --allow-env`
Expected: FAIL — `checkRateLimit` not defined.

- [ ] **Step 6: Implement `rateLimit.ts`**

```ts
// Per-user fixed-window rate limiter backed by public.bump_rate_limit().
export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
}

export async function checkRateLimit(
  supabaseAdmin: any,
  userId: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const { data, error } = await supabaseAdmin.rpc('bump_rate_limit', {
    p_user_id: userId,
    p_bucket: bucket,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    // Fail open on infra error (do not block legit users), but log.
    console.warn('⚠️ rate limit check failed, allowing:', error.message);
    return { allowed: true, count: 0, limit };
  }
  const count = Number(data) || 0;
  return { allowed: count <= limit, count, limit };
}
```

- [ ] **Step 7: Run test to verify it passes**

Run: `deno test supabase/functions/_shared/rateLimit.test.ts --allow-env`
Expected: PASS (both).

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/20260530120300_create_rate_limit_table.sql supabase/functions/_shared/rateLimit.ts supabase/functions/_shared/rateLimit.test.ts
git commit -m "feat(infra): add shared per-user rate limiter for edge functions"
```

---

### Task 11: Apply rate limits to free paid features

**Files:**
- Modify: `supabase/functions/fashion-search/index.ts:372` (after auth, before search)
- Modify: `supabase/functions/item-flat-lay-conversion/index.ts` (after auth)
- Modify: `supabase/functions/garment-detection/index.ts` (after auth)

**Limits (launch defaults — tune later):** search free=50/day, Pro=300/day; flat-lay=30/day; garment-detection=100/day. (These are per-user caps to stop abuse, not revenue gates.)

- [ ] **Step 1: Gate `fashion-search`**

In `fashion-search/index.ts`, after the `getUser()` block (line 364) and after `body` is parsed (line 372), insert:
```ts
    // Per-user daily search cap (abuse protection; Pro gets a higher ceiling).
    const isPro = await (async () => {
      const { data: prof } = await authClient
        .from('profiles').select('subscription_tier').eq('id', user.id).maybeSingle();
      return prof?.subscription_tier === 'pro';
    })();
    const searchLimit = isPro ? 300 : 50;
    const rl = await checkRateLimit(supabaseAdmin, user.id, 'fashion_search', searchLimit, 86400);
    if (!rl.allowed) {
      return new Response(
        JSON.stringify({ success: false, error: 'RATE_LIMITED',
          message: isPro ? 'Daily search limit reached.' : 'Daily search limit reached. Upgrade to Pro for more.' }),
        { status: 429, headers: { 'Content-Type': 'application/json', ...corsHeaders } },
      );
    }
```
Add import at top: `import { checkRateLimit } from '../_shared/rateLimit.ts';`

> **Implementer note:** confirm the admin/service-role client variable name in this function (the rate limiter needs service-role to call the SECURITY DEFINER function). If only `authClient` exists, create a service-role client as the other functions do (`createClient(url, SERVICE_ROLE_KEY)`), matching the pattern in `veo-video-generation/index.ts` (`supabaseAdmin`).

- [ ] **Step 2: Gate `item-flat-lay-conversion`**

After its auth/userId resolution, insert the same pattern with `bucket='flat_lay'`, `limit=30`, no Pro distinction:
```ts
    const rl = await checkRateLimit(supabaseAdmin, userId, 'flat_lay', 30, 86400);
    if (!rl.allowed) {
      return new Response(JSON.stringify({ success: false, error: 'RATE_LIMITED', message: 'Daily limit reached for item conversion.' }),
        { status: 429, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
    }
```
Add the import. Verify the userId/admin client names first by reading the file's auth block.

- [ ] **Step 3: Gate `garment-detection`**

Same pattern, `bucket='garment_detection'`, `limit=100`. Verify auth/client names by reading the file first.

- [ ] **Step 4: Manual smoke test**

For each function, confirm the (limit+1)th call in a window returns 429. Watch the counter:
```sql
SELECT user_id, bucket, window_start, count FROM edge_rate_limits
WHERE user_id='<your-id>' ORDER BY window_start DESC;
```

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/fashion-search/index.ts supabase/functions/item-flat-lay-conversion/index.ts supabase/functions/garment-detection/index.ts
git commit -m "feat(infra): rate-limit search and free support edge functions"
```

---

### Task 12: Deploy edge functions

**Files:** none (deploy step).

- [ ] **Step 1: STOP — user approves deploy.** Edge function changes only take effect after deploy.

- [ ] **Step 2: Deploy the changed functions (user-approved)**

```bash
supabase functions deploy gemini-virtual-tryon veo-video-generation fashion-search item-flat-lay-conversion garment-detection --project-ref jiwiclemrwjojoewmcnc
```
Or via MCP `deploy_edge_function` per function.

- [ ] **Step 3: Smoke test each gated path** as a free and a Pro account per the manual tests above.

---

## Out of scope (deferred to a separate plan)

These were in the audit but are NOT in this plan — they require real payment-provider integration and device/CLI testing:

- **#1 — Real Apple App Store Server API JWS verification** (`validate-apple-receipt` currently trusts the client). Without this, the #2 body-encoding fix just makes fake Pro easier. **High priority for a follow-up plan before taking real money.**
- **#2 — Apple purchase body double-encoding bug** (`appleIAPService.ts:318`). One-line client fix, but pointless to ship without #1, so grouped with it.
- **#6 — Stripe webhook** for server-side subscription activation.
- **#9/#10/#11/#12** — broader rate limiting on try-on itself, CORS cleanup (stale `colorsoflife.app` → `glook.store`), `verify_jwt` config.toml, replay-path hardening.

Task 9 (credit provisioning on activation) is partially entangled with #1/#6 — resolve its Step 2 decision before assuming activation exists.

---

## Self-Review Notes

- **Spec coverage:** #3→Task1, #4→Task2, #8→Task3, own-Pro→Task4, override→Task5, #5→Task6, variations→Task7, videos→Task8, provisioning gap→Task9, rate-limit infra→Task10, apply→Task11, deploy→Task12. All agreed rules covered.
- **Type consistency:** `consumeVariationCredit`/`refundVariationCredit`/`consumeVideoCredit`/`refundVideoCredit` all exist in `_shared/subscription.ts`. `checkRateLimit` signature `(client, userId, bucket, limit, windowSeconds)` used consistently in Tasks 10 and 11. `bump_rate_limit(uuid, text, integer)` matches the RPC call args.
- **Known verification dependencies flagged inline:** `profiles` column list (Task 1), client write grep (Task 2), admin-client variable names (Task 11), provisioning existence (Task 9).
```
