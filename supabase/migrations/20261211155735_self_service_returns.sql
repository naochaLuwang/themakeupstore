-- Self-service return vs exchange choices.
ALTER TABLE public.return_requests
  ADD COLUMN IF NOT EXISTS request_type text NOT NULL DEFAULT 'return',
  ADD COLUMN IF NOT EXISTS return_method text NOT NULL DEFAULT 'pickup',
  ADD COLUMN IF NOT EXISTS exchange_variant_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'return_requests_exchange_variant_fkey') THEN
    ALTER TABLE public.return_requests
      ADD CONSTRAINT return_requests_exchange_variant_fkey
      FOREIGN KEY (exchange_variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'return_requests_type_check') THEN
    ALTER TABLE public.return_requests
      ADD CONSTRAINT return_requests_type_check CHECK (request_type IN ('return', 'exchange'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'return_requests_method_check') THEN
    ALTER TABLE public.return_requests
      ADD CONSTRAINT return_requests_method_check CHECK (return_method IN ('pickup', 'store'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'return_requests_exchange_variant_check') THEN
    ALTER TABLE public.return_requests
      ADD CONSTRAINT return_requests_exchange_variant_check CHECK (
        request_type = 'exchange'
        OR (request_type = 'return' AND exchange_variant_id IS NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS return_requests_exchange_variant_idx
  ON public.return_requests (exchange_variant_id)
  WHERE exchange_variant_id IS NOT NULL;
