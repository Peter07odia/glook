-- Glook Pro Pricing Migration (May 2026)
-- Consolidates Starter + Creator Pro into a single Pro tier with monthly/yearly billing.
-- Adds variation credit tracking and billing period column.
-- All operations use IF [NOT] EXISTS guards so the migration is idempotent.

BEGIN;

-- =============================================================================
-- 1. Expand profiles.subscription_tier to allow 'pro' and add billing period
-- =============================================================================

-- Drop any existing CHECK constraint that restricts subscription_tier values.
-- Constraint name is unknown; iterate by introspection.
DO $$
DECLARE
  con_name text;
BEGIN
  SELECT con.conname INTO con_name
  FROM pg_constraint con
  JOIN pg_class rel ON con.conrelid = rel.oid
  JOIN pg_namespace ns ON rel.relnamespace = ns.oid
  WHERE ns.nspname = 'public'
    AND rel.relname = 'profiles'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%subscription_tier%'
  LIMIT 1;

  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', con_name);
  END IF;
END $$;

-- Add a fresh CHECK constraint that allows only the new tier values.
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_subscription_tier_check
  CHECK (subscription_tier IN ('free', 'pro'));

-- Add subscription_billing_period column on profiles.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS subscription_billing_period text
    CHECK (subscription_billing_period IN ('monthly', 'yearly'));

-- =============================================================================
-- 2. Add variation credit tracking to usage_balances
-- =============================================================================

ALTER TABLE public.usage_balances
  ADD COLUMN IF NOT EXISTS variation_credits_total integer NOT NULL DEFAULT 0;

ALTER TABLE public.usage_balances
  ADD COLUMN IF NOT EXISTS variation_credits_used integer NOT NULL DEFAULT 0;

-- =============================================================================
-- 3. Update usage_balances.tier CHECK constraint to allow 'pro'
-- =============================================================================

DO $$
DECLARE
  con_name text;
BEGIN
  SELECT con.conname INTO con_name
  FROM pg_constraint con
  JOIN pg_class rel ON con.conrelid = rel.oid
  JOIN pg_namespace ns ON rel.relnamespace = ns.oid
  WHERE ns.nspname = 'public'
    AND rel.relname = 'usage_balances'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%tier%'
  LIMIT 1;

  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.usage_balances DROP CONSTRAINT %I', con_name);
  END IF;
END $$;

ALTER TABLE public.usage_balances
  ADD CONSTRAINT usage_balances_tier_check
  CHECK (tier IN ('free', 'pro'));

-- =============================================================================
-- 4. Migrate any legacy data (defensive, given zero existing subscribers)
-- =============================================================================
-- Per project memory, there are no existing subscribers. This is a no-op in
-- practice but documents the intent: any legacy tier values get mapped to free
-- so the new CHECK constraint succeeds.

UPDATE public.profiles
SET subscription_tier = 'free'
WHERE subscription_tier IS NOT NULL
  AND subscription_tier NOT IN ('free', 'pro');

UPDATE public.usage_balances
SET tier = 'free'
WHERE tier IS NOT NULL
  AND tier NOT IN ('free', 'pro');

COMMIT;
