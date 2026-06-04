# Glook Pre-Launch Security Audit — 2026-05-30

**Scope:** Supabase RLS, edge function auth, payments (Apple IAP + Stripe), rate limits/abuse, secret handling.
**Method:** Repo + migration source review. Live Supabase verification was NOT possible (MCP server returned `Unauthorized` — no `SUPABASE_ACCESS_TOKEN`). Items marked **VERIFY LIVE** require running the included SQL against production before launch.
**Status:** Report only. No code changed.


---

## Severity summary

| # | Severity | Finding | Verified |
|---|----------|---------|----------|
| 1 | 🔴 CRITICAL | Apple receipt validation does not verify with Apple (trusts client) | Code-confirmed |
| 2 | 🔴 CRITICAL | App Store purchase bug: double-encoded request body | Code-confirmed |
| 3 | 🔴 CRITICAL | `profiles` UPDATE policy lets users self-upgrade to `pro` | Code-confirmed; VERIFY LIVE grants |
| 4 | 🔴 CRITICAL | `usage_balances` RLS unknown — no policy in migrations | VERIFY LIVE |
| 5 | 🔴 CRITICAL | No-usage-row fallback grants 999,999 credits | Code-confirmed |
| 6 | 🟡 HIGH | No Stripe webhook → activation path unconfirmed/spoofable | Code-confirmed absence |
| 7 | 🟡 HIGH | Permissive storage policies (`avatars`, `search-images`) | Code-confirmed |
| 8 | 🟡 HIGH | `user_avatars` `auth.uid() IS NULL` policy bypass | Code-confirmed |
| 9 | 🟡 HIGH | No rate limiting on any edge function | Code-confirmed |
| 10 | 🟢 MEDIUM | CORS `*` on several functions; inconsistent allow-lists | Code-confirmed |
| 11 | 🟢 MEDIUM | `verify_jwt` not configured (no `config.toml`) | VERIFY LIVE |
| 12 | 🟢 LOW | `iap_transactions` non-fatal insert failure on replay path | Code-confirmed |

---

## 1. 🔴 Apple receipt validation trusts the client (revenue bypass)

**File:** `supabase/functions/validate-apple-receipt/index.ts:137-168`

The function records the transaction and grants `pro` **without ever validating the purchase with Apple**. Real JWS verification is a `TODO` (lines 142-146), gated behind `APP_STORE_ENVIRONMENT === 'production'`, and even then only logs.

**Impact:** Anyone with a valid app JWT can POST `{ productId: "com.glook.pro.yearly", transactionId: "<any-unique-string>" }` and receive `subscription_tier = 'pro'`. The replay guard (unique `transaction_id`) only stops reuse of the *same* fake id — a new random id each time bypasses it.

**Fix:** Implement App Store Server API JWS verification of `purchaseToken` (StoreKit 2 `signedTransactionInfo`) against Apple's public keys before granting any tier. Verify `bundleId`, `productId`, and that the transaction is not refunded/expired. Do not grant on the `sandbox` shortcut in production builds.

---

## 2. 🔴 The actual "Failed to validate purchase with server" bug

**File:** `src/services/payments/appleIAPService.ts:315-334`

```ts
const { data, error } = await supabase.functions.invoke('validate-apple-receipt', {
  body: JSON.stringify({ userId, productId, transactionId, ... }),  // ← double-encoded
  headers: { 'Content-Type': 'application/json' },
});
```

`supabase.functions.invoke()` already JSON-stringifies an object body. Passing a pre-stringified **string** makes the server receive a JSON-encoded string; `await req.json()` (server line 92) then returns a *string*, so `const { productId, transactionId } = body` are `undefined` → server returns 400 `Missing required fields` → client throws `"Failed to validate purchase with server"` (line 333).

Contrast: `stripePaymentSheetService.ts:113` deliberately stringifies because `create-payment-sheet` parses raw text. The two functions have **opposite body contracts**; the Apple client is wired to the wrong one.

**Fix (one line):** pass a plain object as `body` (drop `JSON.stringify` and the manual header), OR change the server to parse raw text. Prefer fixing the client to pass an object since the server uses `req.json()`.

---

## 3. 🔴 Users can self-upgrade to Pro via direct profile UPDATE

**File:** `supabase/migrations/20250622120000_fix_all_rls_policies.sql:94-97`

```sql
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
```

RLS is **row-level, not column-level**. No `REVOKE/GRANT (columns)` on `profiles` exists in any migration. So a signed-in user can call the REST API:
`PATCH /rest/v1/profiles?id=eq.<their-id>` with `{ "subscription_tier": "pro" }` and the policy permits it (own row). Free Pro, no payment, no IAP.

**Impact:** Total bypass of the entire payment system.

**Fix options:**
- Column-level grants: `REVOKE UPDATE ON public.profiles FROM authenticated; GRANT UPDATE (display_name, avatar_url, /* safe cols */) ON public.profiles TO authenticated;` (omit `subscription_tier`, `subscription_source`, `subscription_billing_period`, `current_plan_started_at`).
- Or move all subscription columns to a separate table writable only by `service_role`, with a read-only view for clients.

**VERIFY LIVE:**
```sql
SELECT grantee, privilege_type, column_name
FROM information_schema.column_privileges
WHERE table_name = 'profiles' AND grantee IN ('anon','authenticated');
-- And test as a normal user (anon key + user JWT):
-- update profiles set subscription_tier='pro' where id = auth.uid();
```

---

## 4. 🔴 usage_balances RLS is unverified — credit tampering risk

`usage_balances` is only `ALTER`ed in migrations (`20260518120000`); its `CREATE TABLE` and any RLS policy are **not in the repo**. No `ENABLE ROW LEVEL SECURITY` or policy for it appears in any migration.

**Impact if RLS is off or permissive:** A user could directly UPDATE their own `tryon_credits_total`/`video_credits_total` to any value, or reset `*_used` to 0 → unlimited paid features. This is the credit-system equivalent of #3.

**VERIFY LIVE:**
```sql
SELECT relrowsecurity FROM pg_class WHERE relname = 'usage_balances';   -- must be true
SELECT * FROM pg_policies WHERE tablename = 'usage_balances';            -- inspect policies
SELECT grantee, privilege_type, column_name FROM information_schema.column_privileges
WHERE table_name='usage_balances' AND grantee IN ('anon','authenticated');
```
**Fix:** Enable RLS; allow `SELECT` of own row only; **no** client `INSERT/UPDATE` — credits are written exclusively by `service_role` in edge functions.

---

## 5. 🔴 Missing-usage-row fallback grants effectively unlimited credits

**File:** `supabase/functions/_shared/subscription.ts:76-85`

When no current `usage_balances` row exists, `consumeCredit` returns `remainingCredits: 999_999` and proceeds. So any user without a usage row for the current period gets unlimited try-ons/videos. Combined with #4 (a user could delete/avoid their row) this is exploitable; even without, it's fragile for brand-new users.

**Fix:** Treat "no usage row" as **zero credits** (or auto-provision a free-tier row) in production. Gate the 999,999 fallback behind an explicit non-production flag, not as the default.

---

## 6. 🟡 No Stripe webhook — subscription activation path unconfirmed

No `stripe.webhooks.constructEvent` / `STRIPE_WEBHOOK_SECRET` handler exists in the repo. `create-payment-sheet` only returns a client secret. If tier activation happens client-side after `confirmPayment`, it is spoofable (see #3). If it happens nowhere, Stripe purchases don't grant Pro.

**Fix:** Add a Stripe webhook edge function that verifies the signature with `STRIPE_WEBHOOK_SECRET` and activates the tier on `checkout.session.completed` / `invoice.paid` using `service_role`. Never set tier from the client.

**VERIFY LIVE:** `supabase functions list` — is there a deployed function granting tier from Stripe events?

---

## 7. 🟡 Overly permissive storage policies

- `20250622120000_fix_all_rls_policies.sql:15-30`: avatar INSERT/UPDATE/SELECT/DELETE allow **any** caller as long as `bucket_id = 'avatars'` — no owner check on insert/read/delete. Any authenticated (or anon, depending on grants) user can read or delete **other users'** avatars.
- `20250710163500_create_search_images_bucket.sql:10-17`: "Allow public uploads to search-images bucket" with `WITH CHECK (true)` — unauthenticated uploads possible → storage abuse / cost.

**Fix:** Scope avatar policies to `(storage.foldername(name))[1] = auth.uid()::text` for read/update/delete (the later `20250702150414` migration does this correctly for upload — apply the same to all verbs). Remove public upload on `search-images`; uploads should be `service_role` only.

---

## 8. 🟡 `auth.uid() IS NULL` widens user_avatars access

**File:** `20250622120000_fix_all_rls_policies.sql:50-57`

Policies use `USING (auth.uid() = user_id OR auth.uid() IS NULL)` "to allow edge function access." But edge functions use `service_role` (which bypasses RLS), so the `IS NULL` clause is unnecessary — and it grants access to any **anonymous/unauthenticated** context. Insert policy is `WITH CHECK (true)`.

**Fix:** Drop the `OR auth.uid() IS NULL` clause and the `WITH CHECK (true)` insert; scope to `auth.uid() = user_id`. Edge functions retain access via service role.

---

## 9. 🟡 No rate limiting on edge functions

None of `fashion-search`, `gemini-virtual-tryon`, `validate-apple-receipt`, `veo-video-generation`, `item-flat-lay-conversion` implement request rate limiting. `fashion-search` calls paid 3rd-party APIs (Google/SerpAPI/Brave) — an authenticated user can hammer it and run up cost. The 429s in `gemini-virtual-tryon` are *upstream* Gemini quota passthrough, not your own limiter.

**Fix:** Add per-user rate limiting (e.g. a `request_log` table or Postgres counter keyed by `user_id` + window, or Supabase's built-in rate limiting if available on your plan). Prioritize `fashion-search` (direct $$) and `validate-apple-receipt` (fraud surface).

---

## 10. 🟢 CORS inconsistency

`gemini-virtual-tryon`, `veo-video-generation`, and `_shared/cors.ts` use `Access-Control-Allow-Origin: '*'`, while `fashion-search`/`item-flat-lay-conversion`/`garment-detection` use an allow-list defaulting to `https://colorsoflife.app` (stale domain — brand is now `glook.store`). For a native app CORS is not a primary control, but the inconsistency and stale origin should be cleaned up. `validate-apple-receipt` correctly defaults to `https://glook.store`.

**Fix:** Standardize on a single allow-list helper; update the default origin to `glook.store`.

---

## 11. 🟢 verify_jwt not configured

No `supabase/config.toml` exists, so per-function `verify_jwt` settings are not in source control. Functions do verify JWTs in code (`authClient.auth.getUser()`), which is good defense-in-depth, but platform-level `verify_jwt = true` should also be set so unauthenticated requests are rejected before hitting your code (and your billed invocation).

**VERIFY LIVE:** Confirm each function's JWT setting in the Supabase dashboard. Note: a Stripe/Apple webhook function would need `verify_jwt = false` + its own signature check.

---

## 12. 🟢 Replay path returns success on transaction-record failure

**File:** `validate-apple-receipt/index.ts:165-168` — insert failure is non-fatal and activation proceeds. If the unique-constraint insert fails for a reason other than "already processed," the replay guard is weakened. Low risk once #1 (real Apple verification) is in place.

---

## Recommended pre-Monday priority order

1. **#2** — fix the body encoding (unblocks legitimate buyers; ~1 line).
2. **#3 + #4 + #5** — lock down `profiles`/`usage_balances` writes and the credit fallback (these are open revenue bypasses, exploitable today).
3. **#1** — implement real Apple JWS verification (without it, #2's fix just makes free Pro easier).
4. **#6** — confirm/secure Stripe activation.
5. **#7, #8, #9** — storage scoping + rate limiting.
6. **#10, #11, #12** — cleanup/hardening.

> ⚠️ Note on launch readiness: #1 and #6 are not "one-line" fixes — real Apple/Stripe server-side verification is required to safely take money. If Monday is firm, the honest minimum is: fix #2, lock #3/#4/#5, and implement #1. Shipping payments without #1 means the store can be defrauded from day one.
