-- 20260530120250_normalize_subscription_tiers.sql
-- Reconcile legacy 3-tier model with current 2-tier code.
--
-- The DB check constraints on profiles.subscription_tier and usage_balances.tier
-- allow ('free','starter','creator_pro') — the pre-Glook pricing model. The app
-- code (src/constants/subscriptions.ts) only knows ('free','pro'). As a result,
-- the app's `tier === 'pro'` checks treat legacy 'starter'/'creator_pro' users as
-- FREE (see useUsageBalance.ts), silently downgrading paying users.
--
-- Fix: map both paid legacy tiers -> 'pro' (never downgrade a paying user),
-- then replace both constraints to allow only ('free','pro').
--
-- Mapping decided with user 2026-05-30: starter -> pro, creator_pro -> pro.

BEGIN;

-- profiles --------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_subscription_tier_check;

UPDATE public.profiles
SET subscription_tier = 'pro'
WHERE subscription_tier IN ('starter', 'creator_pro');

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_subscription_tier_check
  CHECK (subscription_tier = ANY (ARRAY['free'::text, 'pro'::text]));

-- usage_balances --------------------------------------------------------------
ALTER TABLE public.usage_balances DROP CONSTRAINT IF EXISTS usage_balances_tier_check;

UPDATE public.usage_balances
SET tier = 'pro'
WHERE tier IN ('starter', 'creator_pro');

ALTER TABLE public.usage_balances
  ADD CONSTRAINT usage_balances_tier_check
  CHECK (tier = ANY (ARRAY['free'::text, 'pro'::text]));

COMMIT;
