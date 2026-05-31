-- 20260530120000_lockdown_profiles_grants.sql
-- Fix #3 (Glook Pre-Launch Security Audit 2026-05-30):
-- Users can currently self-upgrade to Pro via a direct PATCH on profiles.
-- RLS gates *rows*; column grants gate *columns*. The own-row UPDATE policy is
-- fine, but authenticated/anon hold table-wide column UPDATE covering
-- subscription_tier, is_premium, etc. Revoke client write on subscription/
-- billing/system columns so only service_role (edge functions, after payment
-- verification) can change them. Re-grant only the columns a user legitimately
-- edits about themselves.
--
-- Column list verified against live information_schema.columns on 2026-05-30.

BEGIN;

-- Remove blanket column write access for client roles.
REVOKE UPDATE ON public.profiles FROM authenticated;
REVOKE UPDATE ON public.profiles FROM anon;
REVOKE INSERT ON public.profiles FROM anon;  -- anon should never insert profiles

-- Re-grant UPDATE only on columns a user legitimately edits about themselves.
-- `email` is included because the client profile upsert (profileService.ts
-- upsertProfile) always re-writes email in the SET clause on the UPDATE path;
-- omitting it would make every Settings/onboarding profile save fail with a
-- column-permission error. RLS still confines this to the user's own row, and
-- email is not a billing/entitlement field.
-- Deliberately EXCLUDED (service_role only): subscription_tier, is_premium,
-- subscription_source, subscription_cancel_at_period_end, subscription_canceled_at,
-- current_plan_started_at, intro_period_expires_at, stripe_customer_id,
-- storage_used_mb, storage_limit_mb, login_count, signup_at, created_at, id,
-- oauth_provider, oauth_provider_id, last_login_at.
GRANT UPDATE (
  email,
  full_name,
  username,
  avatar_url,
  date_of_birth,
  gender,
  phone_number,
  style_preferences,
  favorite_colors,
  clothing_sizes,
  preferred_brands,
  body_measurements,
  notification_preferences,
  privacy_settings,
  security_settings,
  onboarding_completed,
  updated_at
) ON public.profiles TO authenticated;

COMMIT;
