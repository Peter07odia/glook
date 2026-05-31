-- 20260530120100_lockdown_usage_balances.sql
-- Fix #4 (Glook Pre-Launch Security Audit 2026-05-30):
-- Users can currently INSERT/UPDATE/DELETE their own usage_balances rows
-- (self-grant unlimited paid features). Make usage_balances read-only for
-- clients; all writes happen via service_role in edge functions.
-- Also add the missing variation_credits columns referenced by
-- _shared/subscription.ts (absent in the live DB; consumeVariationCredit would
-- otherwise crash).
--
-- Pre-apply grep (2026-05-30) confirmed: client only .select()s usage_balances
-- (ProfileScreen, useUsageBalance, virtualTryOnService). No client writes.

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
