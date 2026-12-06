-- Structured product details: Ingredients and How to Use

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ingredients text,
  ADD COLUMN IF NOT EXISTS how_to_use text;
