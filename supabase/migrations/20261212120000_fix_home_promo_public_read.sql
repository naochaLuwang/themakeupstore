-- Home promo grids failed for anonymous storefront reads with
-- "permission denied for table profiles": the public SELECT policies checked
-- profiles.deleted_at, but anon only has SELECT on id/is_admin/user_type.
-- Admin management uses the service role, so keep these policies public-only.
BEGIN;

DROP POLICY IF EXISTS home_promo_sections_public_select ON public.home_promo_sections;
CREATE POLICY home_promo_sections_public_select
  ON public.home_promo_sections
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at > now())
  );

DROP POLICY IF EXISTS home_promo_tiles_public_select ON public.home_promo_tiles;
CREATE POLICY home_promo_tiles_public_select
  ON public.home_promo_tiles
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.home_promo_sections s
      WHERE s.id = section_id
        AND s.is_active = true
        AND (s.starts_at IS NULL OR s.starts_at <= now())
        AND (s.ends_at IS NULL OR s.ends_at > now())
    )
  );

COMMIT;
