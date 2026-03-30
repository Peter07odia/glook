-- Add iap_transactions table for tracking Apple/Google IAP purchases
-- and subscription_source column to profiles

CREATE TABLE IF NOT EXISTS iap_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_id text NOT NULL,
  original_transaction_id text,
  product_id text NOT NULL,
  purchase_token text,
  transaction_date timestamptz NOT NULL DEFAULT now(),
  platform text NOT NULL DEFAULT 'ios',
  environment text NOT NULL DEFAULT 'sandbox',
  status text NOT NULL DEFAULT 'completed',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(transaction_id)
);

CREATE INDEX IF NOT EXISTS idx_iap_transactions_user_id
  ON iap_transactions(user_id);

CREATE INDEX IF NOT EXISTS idx_iap_transactions_transaction_id
  ON iap_transactions(transaction_id);

ALTER TABLE iap_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own IAP transactions"
  ON iap_transactions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Service role can manage IAP transactions"
  ON iap_transactions FOR ALL
  USING (auth.role() = 'service_role');

-- Add subscription_source to profiles if not present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'subscription_source'
  ) THEN
    ALTER TABLE profiles
      ADD COLUMN subscription_source text DEFAULT 'stripe';
  END IF;
END $$;
