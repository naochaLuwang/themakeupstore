-- Track saved shade variant_id on wishlist items for shade-level wishlist & price-drop alerts

ALTER TABLE public.wishlist
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_wishlist_user_variant
  ON public.wishlist (user_id, variant_id)
  WHERE variant_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.wishlist TO authenticated;
