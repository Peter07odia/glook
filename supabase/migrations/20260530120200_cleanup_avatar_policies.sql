-- 20260530120200_cleanup_avatar_policies.sql
-- Fix #8 (Glook Pre-Launch Security Audit 2026-05-30):
-- user_avatars has duplicate/overlapping RLS policies. Postgres ORs permissive
-- policies together, so the loosest wins. Drop the three loose/redundant ones;
-- correct owner-scoped and service_role policies already exist and are kept.
--
-- Policy names verified against live pg_policies on 2026-05-30.

BEGIN;

-- "Allow avatar updates": qual = (auth.uid() = user_id) OR (auth.uid() IS NULL)
--   The IS NULL clause grants UPDATE to unauthenticated contexts. Redundant with
--   "Users can update own avatars".
DROP POLICY IF EXISTS "Allow avatar updates" ON public.user_avatars;

-- "Allow avatar inserts": with_check = true (anyone can insert any row).
--   Redundant with "Users can insert own avatars".
DROP POLICY IF EXISTS "Allow avatar inserts" ON public.user_avatars;

-- "Service role can update avatars": qual = true, cmd = ALL (blanket allow,
--   mislabeled). Real service-role access is provided by
--   "Service role can manage all avatars" (auth.role() = 'service_role').
DROP POLICY IF EXISTS "Service role can update avatars" ON public.user_avatars;

-- Kept (correct):
--   "Service role can manage all avatars"  ALL    (auth.role() = 'service_role')
--   "Users can insert own avatars"         INSERT (auth.uid() = user_id)
--   "Users can view own avatars"           SELECT (auth.uid() = user_id)
--   "Users can update own avatars"         UPDATE (auth.uid() = user_id)
--   "Users can delete own avatars"         DELETE (auth.uid() = user_id)

COMMIT;
