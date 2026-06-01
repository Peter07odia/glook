-- Google Play Billing launch support.
-- Adds idempotency and audit columns used by validate-google-play-purchase.

ALTER TABLE public.iap_transactions
  ADD COLUMN IF NOT EXISTS google_order_id text,
  ADD COLUMN IF NOT EXISTS entitlement_kind text,
  ADD COLUMN IF NOT EXISTS validation_response jsonb,
  ADD COLUMN IF NOT EXISTS validated_at timestamptz;

-- Purchase tokens / receipts can exceed the btree row-size limit (Apple JWS
-- receipts and Google Play tokens are multi-KB), so index a hash of the token
-- rather than the raw value. md5(purchase_token) is fixed-length and still
-- enforces one row per (token, product, platform) for idempotent purchase
-- validation; the unique violation (23505) the validators rely on is unchanged.
CREATE UNIQUE INDEX IF NOT EXISTS idx_iap_transactions_purchase_token_product_platform
  ON public.iap_transactions (md5(purchase_token), product_id, platform)
  WHERE purchase_token IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_iap_transactions_google_order_id
  ON public.iap_transactions (google_order_id)
  WHERE google_order_id IS NOT NULL;
