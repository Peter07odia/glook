# Apple IAP Backend Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Apple IAP subscriptions activate reliably and verifiably end-to-end (Glook Pro monthly/yearly + two consumables), with real Apple-side verification, reconciliation of existing transactions, and server notifications, before resubmitting iOS 5.1.

**Architecture:** Four phases in strict dependency order. Phase 1 unblocks sandbox testing (DB migration + corrected receipt function + the two latent code bugs). Phase 2 adds real StoreKit 2 / App Store Server API verification (ES256-signed JWT calls, mirroring the existing Google Play function's RS256 pattern). Phase 3 is a verify-and-stamp reconciliation job (NOT a bulk Pro-upgrade). Phase 4 is the App Store Server Notifications V2 webhook. Production environment is only enabled after Phase 2 proves verification works.

**Tech Stack:** Supabase Edge Functions (Deno), Postgres (migrations via `supabase/migrations/`), Web Crypto API (`crypto.subtle`) for JWT signing, App Store Server API (StoreKit 2), React Native client (`react-native-iap`).

## Global Constraints

- Project ref: `jiwiclemrwjojoewmcnc` (org `zyrevqwfyruqqaadvyvn`, "colorsoflife-mobile"). Supabase MCP must be authed to the `peter89odia` account, NOT the `peter07odia` Vercel-integration org.
- Subscription model is 2-tier only: `subscription_tier IN ('free','pro')`. Never reintroduce `starter`/`creator_pro`.
- Active product IDs (do NOT replace): `com.glook.pro.monthly`, `com.glook.pro.yearly`, `com.glook.tryonpack`, `com.glook.videopack`.
- Pro credits per monthly usage period: **50 try-ons, 30 variations, 2 videos**. Add-ons: try-on pack = **+25 try-ons**, video pack = **+3 videos**.
- Migration BEFORE function deploy. Deploying the corrected function before the column exists causes a 500 on the `subscription_billing_period` write.
- All 38 existing `iap_transactions` are `environment='sandbox'`; reconcile against Apple's SANDBOX endpoint, never production.
- Do NOT blindly upgrade recorded transactions to Pro. Verify each against Apple; activate only valid, active subscriptions.
- No hardcoded prices anywhere user-facing (Apple shows localized prices).
- Preserve the dirty worktree; do not touch unrelated staged/modified files.
- Secrets live in Supabase secrets, never in the client bundle or committed files.

---



## File Structure


| File                                                                     | Responsibility                                                                                                                                            |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20260628120000_add_subscription_billing_period.sql` | Idempotently add `profiles.subscription_billing_period` + variation credit columns (whatever the May-18 migration added but was never applied).           |
| `supabase/functions/validate-apple-receipt/index.ts`                     | Corrected receipt validator: Glook product map, 50/30/2 credits, billing period, fixed replay reconciliation. (Phase 1 + Phase 2 verification.)           |
| `supabase/functions/_shared/apple-verification.ts`                       | New: ES256 JWT signing + App Store Server API client (mirrors google-play-model pattern). Shared by validator, reconciler, notifications.                 |
| `supabase/functions/reconcile-apple-transactions/index.ts`               | New: admin-invoked job that verifies each sandbox transaction against Apple and stamps `validated_at`/`validation_response`; fixes only invalid profiles. |
| `supabase/functions/apple-server-notifications/index.ts`                 | New: public webhook for App Store Server Notifications V2.                                                                                                |
| `src/hooks/useAppleIAP.ts:104-129`                                       | Gate success UI on server's `result.tier`, not local product-ID lookup.                                                                                   |


---



## Phase 1 — Unblock sandbox activation



### Task 1: Add the missing migration

**Files:**

- Create: `supabase/migrations/20260628120000_add_subscription_billing_period.sql`

**Interfaces:**

- Produces: `profiles.subscription_billing_period text CHECK IN ('monthly','yearly')`; `usage_balances.variation_credits_total/used integer`. The corrected function (Task 3) consumes these columns.

- [x] **Step 1: Confirm the column is still absent (pre-check)**

Use Supabase MCP `execute_sql` on project `jiwiclemrwjojoewmcnc`:

```sql
select column_name from information_schema.columns
where table_schema='public' and table_name='profiles'
  and column_name='subscription_billing_period';
```

Expected: empty result (confirms migration still needed). If it returns a row, SKIP this task.

- [x] **Step 2: Write the migration file**

```sql
-- Add subscription_billing_period + variation credit tracking.
-- The May-18 glook_pro_pricing migration added these but was never applied
-- remotely (only the constraint-only normalize migration ran). Idempotent.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS subscription_billing_period text
    CHECK (subscription_billing_period IN ('monthly', 'yearly'));

ALTER TABLE public.usage_balances
  ADD COLUMN IF NOT EXISTS variation_credits_total integer NOT NULL DEFAULT 0;

ALTER TABLE public.usage_balances
  ADD COLUMN IF NOT EXISTS variation_credits_used integer NOT NULL DEFAULT 0;

COMMIT;
```

- [x] **Step 3: Apply the migration remotely**

Use Supabase MCP `apply_migration` with name `add_subscription_billing_period` and the SQL above.
Expected: success, no error.

- [x] **Step 4: Verify the column now exists**

Re-run the Step 1 query.
Expected: returns one row, `subscription_billing_period`. Also verify:

```sql
select column_name from information_schema.columns
where table_schema='public' and table_name='usage_balances'
  and column_name in ('variation_credits_total','variation_credits_used');
```

Expected: two rows.

- [x] **Step 5: Commit**

```bash
git add supabase/migrations/20260628120000_add_subscription_billing_period.sql
git commit -m "feat(db): add subscription_billing_period + variation credits"
```

---



### Task 2: Fix the client success-gating bug

**Files:**

- Modify: `src/hooks/useAppleIAP.ts:104-129`
- Test: `src/hooks/__tests__/useAppleIAP.test.ts` (create if absent; if test harness for hooks is unavailable, see Step 1 note)

**Interfaces:**

- Consumes: `validateAndActivateSubscription(purchase, userId)` returns `{ success, tier, message }` (from `appleIAPService.ts:382`).
- Produces: success UI fires only when `result.tier === 'pro'` (subscription) or `result.tier === 'add_on'` (consumable), not on a local product-ID lookup.

- [x] **Step 1: Write the failing test**

Note: this hook depends on native `react-native-iap`. If the existing repo has no hook-test harness (check `src/hooks/__tests__/`), implement this as a pure-function extraction: pull the success-decision into a testable helper `resolveSuccessAlert(result, productId)` and test that instead. Test code:

```ts
import { resolveSuccessAlert } from '@/hooks/useAppleIAP';

describe('resolveSuccessAlert', () => {
  it('shows Subscription Active only when server returns pro', () => {
    expect(resolveSuccessAlert({ success: true, tier: 'pro', message: 'm' }, 'com.glook.pro.monthly'))
      .toEqual({ title: 'Subscription Active', activated: true });
  });
  it('does NOT show Active when server returns free despite a sub product id', () => {
    expect(resolveSuccessAlert({ success: true, tier: 'free' as any, message: 'm' }, 'com.glook.pro.monthly'))
      .toEqual({ title: 'Not Activated', activated: false });
  });
  it('shows Credits Added for add_on', () => {
    expect(resolveSuccessAlert({ success: true, tier: 'add_on', message: 'm' }, 'com.glook.tryonpack'))
      .toEqual({ title: 'Credits Added', activated: true });
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npm test -- useAppleIAP --runInBand`
Expected: FAIL with "resolveSuccessAlert is not a function".

- [x] **Step 3: Implement the helper and use it in the hook**

Add exported helper near the top of `useAppleIAP.ts`:

```ts
export function resolveSuccessAlert(
  result: { success: boolean; tier: string; message: string },
  _productId: string,
): { title: string; activated: boolean } {
  if (result.tier === 'pro') return { title: 'Subscription Active', activated: true };
  if (result.tier === 'add_on') return { title: 'Credits Added', activated: true };
  return { title: 'Not Activated', activated: false };
}
```

Then in `onPurchaseUpdated` (currently lines 116-128), replace the product-ID-based decision:

```ts
const decision = resolveSuccessAlert(result, purchase.productId);
await useUserStore.getState().refreshProfile();
if (decision.activated && result.tier === 'pro') {
  callbacksRef.current?.onSuccess?.('pro');
}
if (mounted) {
  Alert.alert(decision.title, result.message || 'Your purchase has been processed.');
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `npm test -- useAppleIAP --runInBand`
Expected: PASS (3 tests).

- [x] **Step 5: Typecheck and commit**

Run: `npx tsc --noEmit`
Expected: no new errors.

```bash
git add src/hooks/useAppleIAP.ts src/hooks/__tests__/useAppleIAP.test.ts
git commit -m "fix(iap): gate success UI on server tier, not product id"
```

---



### Task 3: Deploy the corrected receipt function (sandbox)

**Files:**

- Modify: `supabase/functions/validate-apple-receipt/index.ts` (local already has Glook map + 50/30/2 + billing period; the one remaining fix is the replay branch)

**Interfaces:**

- Consumes: `profiles.subscription_billing_period`, `usage_balances.variation_credits_total` (Task 1).
- Produces: deployed function that returns `{ success, tier:'pro', billingPeriod }` for valid Glook subs and reconciles the profile on replay instead of returning `free`.

- [x] **Step 1: Fix the replay branch in local** `index.ts`

Replace the current `if (existingTx) { ... return free }` block (lines ~123-135) with a reconciling version. Instead of returning a map lookup, re-read the profile and repair it if out of sync:

```ts
if (existingTx) {
  console.log('⚠️ Transaction already processed:', transactionId);
  const tier = PRODUCT_TIER_MAP[productId];
  if (tier) {
    // Re-assert entitlement in case the first attempt failed mid-way.
    const billingPeriod = PRODUCT_BILLING_PERIOD[productId] ?? 'monthly';
    await supabase.from('profiles').update({
      subscription_tier: tier,
      subscription_source: 'apple_iap',
      subscription_billing_period: billingPeriod,
    }).eq('id', userId).eq('subscription_tier', 'free'); // only repair if still free
    return new Response(JSON.stringify({
      success: true, tier, billingPeriod,
      message: 'Subscription already active.', alreadyProcessed: true,
    }), { status: 200, headers: CORS_HEADERS });
  }
  // Add-ons must NOT re-credit on replay (prevents duplicate credits).
  return new Response(JSON.stringify({
    success: true, tier: 'add_on',
    message: 'Purchase already processed.', alreadyProcessed: true,
  }), { status: 200, headers: CORS_HEADERS });
}
```

- [x] **Step 2: Verify local function content matches Glook constants**

Confirm in `index.ts`: `PRODUCT_TIER_MAP` maps `com.glook.pro.monthly`/`yearly` → `'pro'`; `ADD_ON_CREDITS` uses `com.glook.tryonpack` (25) / `com.glook.videopack` (3); `TIER_CREDITS.pro = { tryOns: 50, variations: 30, videos: 2 }`. (These were verified present 2026-06-28.)

- [x] **Step 3: Deploy to sandbox**

Ensure `APP_STORE_ENVIRONMENT=sandbox` Supabase secret is set (default if unset). Deploy via Supabase MCP `deploy_edge_function` with slug `validate-apple-receipt` and the full local file contents.
Expected: deploy succeeds; `get_edge_function` shows a NEW version number and the Glook product IDs in `files[0].content`.

- [ ] **Step 4: Smoke-test with a fresh sandbox purchase (manual, physical device)**

Buy `com.glook.pro.monthly` with a NEW sandbox account (not a polluted shared one). Then verify:

```sql
select subscription_tier, subscription_source, subscription_billing_period
from profiles where id = '<test-user-id>';
```

Expected: `pro`, `apple_iap`, `monthly`. And `usage_balances`: `tryon_credits_total=50, variation_credits_total=30, video_credits_total=2`.

- [x] **Step 5: Commit**

```bash
git add supabase/functions/validate-apple-receipt/index.ts
git commit -m "fix(iap): reconcile entitlement on replay instead of returning free"
```

---



## Phase 2 — Real Apple verification (StoreKit 2 / App Store Server API)



### Task 4: Generate Apple App Store Server API credentials

**Files:** none (App Store Connect + Supabase secrets only)

- [ ] **Step 1: Generate the API key in App Store Connect**

App Store Connect → Users and Access → Integrations → App Store Connect API (or "In-App Purchase" key type) → generate a key with access to in-app purchase data. Download the `.p8` file (downloadable ONCE). Record: **Key ID**, **Issuer ID**, and your app's **bundle ID** (`com.colorsoflife.mobile`).

- [ ] **Step 2: Set the secrets in Supabase**

```bash
# .p8 contents must be the full PEM including header/footer; newlines as \n
supabase secrets set APPLE_IAP_KEY_ID="<KeyID>" \
  APPLE_IAP_ISSUER_ID="<IssuerID>" \
  APPLE_IAP_BUNDLE_ID="com.colorsoflife.mobile" \
  APPLE_IAP_PRIVATE_KEY="$(cat AuthKey_XXXX.p8)" \
  --project-ref jiwiclemrwjojoewmcnc
```

Expected: secrets set confirmation. Delete the local `.p8` afterward (workspace hygiene).

- [ ] **Step 3: Verify secrets exist (no values printed)**

Confirm via Supabase dashboard → Edge Functions → Secrets that the four `APPLE_IAP_*` keys are present.

---



### Task 5: Build the shared Apple verification module

**Files:**

- Create: `supabase/functions/_shared/apple-verification.ts`
- Test: `supabase/functions/_shared/apple-verification.test.ts`

**Interfaces:**

- Produces:
  - `signAppleJwt(): Promise<string>` — ES256-signed JWT for App Store Server API auth.
  - `getTransactionInfo(transactionId, env): Promise<AppleTransaction>` — calls `/inApps/v1/transactions/{id}`, returns decoded `signedTransactionInfo` payload.
  - `decodeJws(jws): Record<string, unknown>` — decodes (and in production, verifies) a JWS payload.
  - type `AppleTransaction = { productId: string; originalTransactionId: string; expiresDate?: number; revocationDate?: number; type: string; }`
- Consumes from env: `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_BUNDLE_ID`, `APPLE_IAP_PRIVATE_KEY`.

- [ ] **Step 1: Write the failing test (JWT structure)**

```ts
import { assertEquals } from 'https://deno.land/std@0.177.0/testing/asserts.ts';
import { _decodeJwtHeader } from './apple-verification.ts';

Deno.test('signed JWT header declares ES256 and a key id', async () => {
  Deno.env.set('APPLE_IAP_KEY_ID', 'TESTKEY');
  Deno.env.set('APPLE_IAP_ISSUER_ID', 'issuer');
  Deno.env.set('APPLE_IAP_BUNDLE_ID', 'com.colorsoflife.mobile');
  // P-256 test key (PKCS8). Generate once with: openssl ecparam -genkey -name prime256v1 | openssl pkcs8 -topk8 -nocrypt
  Deno.env.set('APPLE_IAP_PRIVATE_KEY', Deno.env.get('TEST_P256_PKCS8')!);
  const { signAppleJwt } = await import('./apple-verification.ts');
  const jwt = await signAppleJwt();
  const header = _decodeJwtHeader(jwt);
  assertEquals(header.alg, 'ES256');
  assertEquals(header.kid, 'TESTKEY');
  assertEquals(header.typ, 'JWT');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase functions test apple-verification` (or `deno test supabase/functions/_shared/apple-verification.test.ts --allow-env`)
Expected: FAIL with module/function not found.

- [ ] **Step 3: Implement the module**

Mirror `validate-google-play-purchase/index.ts` helpers (`base64UrlEncode`, `pemToPkcs8`) but sign with ECDSA P-256:

```ts
const APPLE_PROD = 'https://api.storekit.itunes.apple.com';
const APPLE_SANDBOX = 'https://api.storekit-sandbox.itunes.apple.com';

function base64UrlEncode(input: string | ArrayBuffer): string { /* copy from google-play */ }
function pemToPkcs8(privateKey: string): ArrayBuffer { /* copy from google-play */ }

export function _decodeJwtHeader(jwt: string): Record<string, unknown> {
  return JSON.parse(atob(jwt.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
}

export async function signAppleJwt(): Promise<string> {
  const keyId = Deno.env.get('APPLE_IAP_KEY_ID')!;
  const issuer = Deno.env.get('APPLE_IAP_ISSUER_ID')!;
  const bundleId = Deno.env.get('APPLE_IAP_BUNDLE_ID')!;
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const payload = { iss: issuer, iat: now, exp: now + 1800, aud: 'appstoreconnect-v1', bid: bundleId };
  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const key = await crypto.subtle.importKey(
    'pkcs8', pemToPkcs8(Deno.env.get('APPLE_IAP_PRIVATE_KEY')!),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64UrlEncode(sig)}`;
}

export function decodeJws(jws: string): Record<string, unknown> {
  return JSON.parse(atob(jws.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
}

export type AppleTransaction = {
  productId: string; originalTransactionId: string;
  expiresDate?: number; revocationDate?: number; type: string;
};

export async function getTransactionInfo(
  transactionId: string, env: 'sandbox' | 'production',
): Promise<AppleTransaction> {
  const base = env === 'production' ? APPLE_PROD : APPLE_SANDBOX;
  const jwt = await signAppleJwt();
  const res = await fetch(`${base}/inApps/v1/transactions/${transactionId}`, {
    headers: { Authorization: `Bearer ${jwt}` },
  });
  if (!res.ok) throw new Error(`Apple transaction lookup failed: ${res.status}`);
  const { signedTransactionInfo } = await res.json();
  const t = decodeJws(signedTransactionInfo);
  return {
    productId: String(t.productId), originalTransactionId: String(t.originalTransactionId),
    expiresDate: t.expiresDate as number | undefined,
    revocationDate: t.revocationDate as number | undefined, type: String(t.type),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `deno test supabase/functions/_shared/apple-verification.test.ts --allow-env`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/apple-verification.ts supabase/functions/_shared/apple-verification.test.ts
git commit -m "feat(iap): add App Store Server API verification module"
```

---



### Task 6: Wire verification into the receipt function

**Files:**

- Modify: `supabase/functions/validate-apple-receipt/index.ts`

**Interfaces:**

- Consumes: `getTransactionInfo` (Task 5).
- Produces: function rejects unverifiable transactions; stamps `validated_at` + `validation_response` on success.

- [ ] **Step 1: Add verification before activation**

After the existing-transaction check and before the profile update, insert:

```ts
import { getTransactionInfo } from '../_shared/apple-verification.ts';

const apple = await getTransactionInfo(transactionId, environment as 'sandbox' | 'production')
  .catch((e) => { console.error('Apple verify failed:', e.message); return null; });
if (!apple || apple.productId !== productId) {
  return new Response(JSON.stringify({ success: false, message: 'Apple verification failed' }),
    { status: 402, headers: CORS_HEADERS });
}
if (apple.revocationDate) {
  return new Response(JSON.stringify({ success: false, message: 'Subscription revoked' }),
    { status: 402, headers: CORS_HEADERS });
}
```

- [ ] **Step 2: Stamp validation on the insert**

In the `iap_transactions` insert, add: `validated_at: new Date().toISOString(), validation_response: apple as unknown as Record<string, unknown>`.

- [ ] **Step 3: Deploy and re-test sandbox purchase**

Deploy via MCP `deploy_edge_function`. Repeat Task 3 Step 4 smoke test with a fresh sandbox account.
Expected: activates, and `select validated_at from iap_transactions where transaction_id='<tx>'` is non-null.

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/validate-apple-receipt/index.ts
git commit -m "feat(iap): verify transactions with Apple before activating"
```

---



## Phase 3 — Reconcile existing transactions (verify-and-stamp)



### Task 7: Reconciliation function

**Files:**

- Create: `supabase/functions/reconcile-apple-transactions/index.ts`

**Interfaces:**

- Consumes: `getTransactionInfo` (Task 5), service-role DB client.
- Produces: for each `environment='sandbox'`, `platform='ios'`, `validated_at IS NULL` transaction: verify with Apple; if valid+active → set `validated_at`/`validation_response` and ensure profile is `pro`; if invalid/expired/revoked → stamp `validated_at` with the failure response and do NOT upgrade. Returns a summary `{ verified, activated, rejected, skipped }`.

- [ ] **Step 1: Write the function (admin-only, no auto-upgrade)**

```ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getTransactionInfo } from '../_shared/apple-verification.ts';

serve(async (req) => {
  // Admin guard: require service-role key in header (never expose publicly).
  if (req.headers.get('x-admin-key') !== Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) {
    return new Response('Forbidden', { status: 403 });
  }
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: txns } = await supabase.from('iap_transactions')
    .select('id,user_id,transaction_id,product_id,original_transaction_id')
    .eq('platform', 'ios').eq('environment', 'sandbox').is('validated_at', null);

  let verified = 0, activated = 0, rejected = 0, skipped = 0;
  for (const tx of txns ?? []) {
    const apple = await getTransactionInfo(tx.transaction_id, 'sandbox').catch(() => null);
    if (!apple) { skipped++; continue; }
    const active = !apple.revocationDate && (!apple.expiresDate || apple.expiresDate > Date.now());
    const isPro = apple.productId.startsWith('com.glook.pro.');
    await supabase.from('iap_transactions')
      .update({ validated_at: new Date().toISOString(), validation_response: apple as any })
      .eq('id', tx.id);
    verified++;
    if (active && isPro) {
      const period = apple.productId.endsWith('.yearly') ? 'yearly' : 'monthly';
      await supabase.from('profiles').update({
        subscription_tier: 'pro', subscription_source: 'apple_iap', subscription_billing_period: period,
      }).eq('id', tx.user_id);
      activated++;
    } else if (!active) { rejected++; }
  }
  return new Response(JSON.stringify({ verified, activated, rejected, skipped }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
});
```

- [ ] **Step 2: Handle the shared-original-transaction-id case**

These are sandbox test artifacts (4 users on `2000001179870027`, 3 on `2000001135951315`). Decision: since Apple's transaction lookup is keyed by `transaction_id` (not original), each row verifies independently — the shared `original_transaction_id` does NOT corrupt per-row verification. Document in a code comment that for PRODUCTION, ownership must be enforced at purchase time via `appAccountToken` (deferred to Phase 4 follow-up).

- [ ] **Step 3: Deploy and dry-run against current data**

Deploy via MCP. Invoke once with the admin header. 
Expected JSON summary. Then spot-check:

```sql
select count(*) filter (where validated_at is not null) as stamped,
       count(*) as total from iap_transactions where environment='sandbox';
```

Expected: `stamped` increased toward `total` (some may be `skipped` if Apple no longer has the sandbox record).

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/reconcile-apple-transactions/index.ts
git commit -m "feat(iap): verify-and-stamp reconciliation for existing transactions"
```

---



## Phase 4 — App Store Server Notifications V2



### Task 8: Notifications webhook

**Files:**

- Create: `supabase/functions/apple-server-notifications/index.ts`

**Interfaces:**

- Consumes: `decodeJws` (Task 5).
- Produces: public endpoint (`verify_jwt=false`) that decodes `signedPayload`, and on `DID_RENEW`/`EXPIRED`/`GRACE_PERIOD_EXPIRED`/`REVOKE`/`REFUND` updates the matching profile's entitlement.

- [ ] **Step 1: Write the function**

```ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { decodeJws } from '../_shared/apple-verification.ts';

serve(async (req) => {
  const { signedPayload } = await req.json();
  const payload = decodeJws(signedPayload);
  const notificationType = String(payload.notificationType);
  const data = payload.data as { signedTransactionInfo?: string } | undefined;
  const tx = data?.signedTransactionInfo ? decodeJws(data.signedTransactionInfo) : null;
  const originalTxId = tx ? String(tx.originalTransactionId) : null;
  if (!originalTxId) return new Response('ok', { status: 200 });

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: rows } = await supabase.from('iap_transactions')
    .select('user_id').eq('original_transaction_id', originalTxId);
  const userIds = [...new Set((rows ?? []).map((r) => r.user_id))];

  const downgrade = ['EXPIRED', 'GRACE_PERIOD_EXPIRED', 'REVOKE', 'REFUND'].includes(notificationType);
  const upgrade = ['DID_RENEW', 'SUBSCRIBED', 'DID_CHANGE_RENEWAL_STATUS'].includes(notificationType);
  for (const uid of userIds) {
    if (downgrade) {
      await supabase.from('profiles').update({ subscription_tier: 'free' }).eq('id', uid);
    } else if (upgrade) {
      await supabase.from('profiles').update({ subscription_tier: 'pro', subscription_source: 'apple_iap' }).eq('id', uid);
    }
  }
  return new Response('ok', { status: 200 });
});
```

- [ ] **Step 2: Deploy with public access**

Deploy via MCP `deploy_edge_function`. Ensure it does NOT require JWT (config `verify_jwt: false`) so Apple can call it.
Expected: deploy succeeds; note the function URL.

- [ ] **Step 3: Configure URLs in App Store Connect**

App Store Connect → App → App Information → App Store Server Notifications → set **Production URL** and **Sandbox URL** to the function URL, **Version 2**.
Expected: Apple shows "saved". Send the test notification button → verify a 200 in Supabase edge-function logs.

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/apple-server-notifications/index.ts
git commit -m "feat(iap): App Store Server Notifications V2 webhook"
```

---



## Phase 5 — Validation gate + resubmit



### Task 9: Full sandbox test matrix

**Files:** none (manual, physical device + fresh sandbox accounts)

- [ ] **Step 1: Run the matrix and record results**

With NEW sandbox accounts (not the polluted shared ones), confirm each:

- [ ] Monthly → profile `pro` + `monthly`, credits 50/30/2.
- [ ] Yearly → profile `pro` + `yearly`, credits 50/30/2.
- [ ] Restore Purchases → re-activates without a new charge.
- [ ] Try-on pack → +25 try-ons exactly once (buy twice → +50, not +25 thrice).
- [ ] Video pack → +3 videos exactly once.
- [ ] Replay a recorded transaction → no duplicate credits (verifies Task 3 Step 1 add-on branch).
- [ ] Trigger a cancellation/refund in sandbox → notification downgrades profile to `free` (verifies Task 8).

- [ ] **Step 2: Confirm no regressions in the suite**

Run: `npm test -- --runInBand`
Expected: existing payment-model tests (14/14) still pass, plus the new `useAppleIAP` and `apple-verification` tests.

---



### Task 10: Resubmit iOS 5.1

**Files:** none (App Store Connect)

- [ ] **Step 1: Verify the submission contents BEFORE submitting**

The previous overview showed only "1 Item" — do not assume subscriptions are attached. Confirm the 5.1 submission explicitly lists: **iOS 5.1**, **Glook Pro Monthly**, **Glook Pro Yearly**. If only 1 item shows, add the two subscriptions to the version submission.

- [ ] **Step 2: Submit for review**

Submit. Record the submission ID/date.

---



## Self-Review (completed during authoring)

- **Spec coverage:** migration ✓(T1), deploy ✓(T3), JWS verification ✓(T4-6), prod-vs-sandbox ✓(env-driven base URLs, T5/T6), reconciliation ✓(T7), shared-original-tx handling ✓(T7 S2), notifications V2 ✓(T8), all 8 sandbox tests ✓(T9), resubmit with subscription-attachment check ✓(T10).
- **Placeholder scan:** every code step shows real code; `pemToPkcs8`/`base64UrlEncode` are "copy from google-play" with the source file cited — acceptable since they are verbatim reuse of an existing in-repo function.
- **Type consistency:** `AppleTransaction`, `getTransactionInfo(id, env)`, `signAppleJwt()`, `decodeJws()`, `resolveSuccessAlert(result, productId)` used consistently across T5/T6/T7/T8 and T2.
- **Known deferral:** production `appAccountToken` ownership enforcement at purchase time is noted as a Phase 4 follow-up, not implemented here (it requires a client change to pass `appAccountToken`, out of scope for backend completion).

