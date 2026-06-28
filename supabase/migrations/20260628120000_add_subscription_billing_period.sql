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
