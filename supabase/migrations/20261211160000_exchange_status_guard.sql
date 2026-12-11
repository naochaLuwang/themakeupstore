-- Guard: an exchange request can never be marked "refunded".
-- Exchanges reserve replacement stock instead of paying money back, so a
-- "refunded" status on an exchange is always a mistake (for example a manual
-- SQL edit or an old client posting the refund action).
-- Idempotent: safe to run again, and safe when rows already exist.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'return_requests_exchange_not_refunded'
  ) THEN
    -- NOT VALID keeps any existing bad row in place instead of failing the deploy.
    ALTER TABLE public.return_requests
      ADD CONSTRAINT return_requests_exchange_not_refunded
      CHECK (request_type = 'return' OR status <> 'refunded') NOT VALID;
  END IF;
END $$;

-- Validate when the table is already clean; ignore the error if old rows need review.
DO $$
BEGIN
  ALTER TABLE public.return_requests
    VALIDATE CONSTRAINT return_requests_exchange_not_refunded;
EXCEPTION
  WHEN check_violation THEN
    RAISE NOTICE 'Existing exchange rows are marked refunded. Review them, then run: ALTER TABLE public.return_requests VALIDATE CONSTRAINT return_requests_exchange_not_refunded;';
END $$;
