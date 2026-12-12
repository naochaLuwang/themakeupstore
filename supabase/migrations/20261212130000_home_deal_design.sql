-- Store validated presentation settings as JSON so admins can control
-- typography, colours, spacing, grid layout and tile overlays without adding
-- a dedicated column for every style option.
ALTER TABLE public.home_promo_sections
  ADD COLUMN IF NOT EXISTS design jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.home_promo_tiles
  ADD COLUMN IF NOT EXISTS design jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.home_promo_sections
  DROP CONSTRAINT IF EXISTS home_promo_sections_design_object;
ALTER TABLE public.home_promo_sections
  ADD CONSTRAINT home_promo_sections_design_object
  CHECK (jsonb_typeof(design) = 'object');

ALTER TABLE public.home_promo_tiles
  DROP CONSTRAINT IF EXISTS home_promo_tiles_design_object;
ALTER TABLE public.home_promo_tiles
  ADD CONSTRAINT home_promo_tiles_design_object
  CHECK (jsonb_typeof(design) = 'object');
