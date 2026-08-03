BEGIN;

CREATE TABLE IF NOT EXISTS public.internal_test_entitlements (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  unlimited_generation boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.internal_test_entitlements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.internal_test_entitlements FROM anon;
REVOKE ALL ON public.internal_test_entitlements FROM authenticated;
GRANT SELECT (user_id, unlimited_generation)
  ON public.internal_test_entitlements TO authenticated;
GRANT ALL ON public.internal_test_entitlements TO service_role;

DROP POLICY IF EXISTS "Users can read own internal test entitlement"
  ON public.internal_test_entitlements;
CREATE POLICY "Users can read own internal test entitlement"
  ON public.internal_test_entitlements
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

COMMENT ON TABLE public.internal_test_entitlements IS
  'Service-role-managed feature entitlements for internal QA accounts.';
COMMENT ON COLUMN public.internal_test_entitlements.unlimited_generation IS
  'Bypasses try-on, variation, and video credit consumption for this internal account.';

COMMIT;
