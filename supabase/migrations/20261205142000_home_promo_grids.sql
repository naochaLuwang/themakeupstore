-- Dynamic homepage promo grid sections and tiles (Nykaa-style 2-col mobile / 4-col desktop grids).
BEGIN;

CREATE TABLE IF NOT EXISTS public.home_promo_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eyebrow text,
  title text NOT NULL,
  subtitle text,
  position integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT home_promo_sections_title_nonempty CHECK (length(trim(title)) > 0),
  CONSTRAINT home_promo_sections_window_valid CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS public.home_promo_tiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id uuid NOT NULL REFERENCES public.home_promo_sections(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  offer_badge text,
  title text,
  subtitle text,
  link_url text,
  position integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT home_promo_tiles_image_nonempty CHECK (length(trim(image_url)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_home_promo_sections_active_pos
  ON public.home_promo_sections (is_active, position, created_at);

CREATE INDEX IF NOT EXISTS idx_home_promo_tiles_section_pos
  ON public.home_promo_tiles (section_id, is_active, position, created_at);

ALTER TABLE public.home_promo_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_promo_tiles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.home_promo_sections, public.home_promo_tiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.home_promo_sections, public.home_promo_tiles TO anon, authenticated;
GRANT ALL ON public.home_promo_sections, public.home_promo_tiles TO service_role;

DROP POLICY IF EXISTS home_promo_sections_public_select ON public.home_promo_sections;
CREATE POLICY home_promo_sections_public_select
  ON public.home_promo_sections
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_active = true
      AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at > now())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
        AND (p.is_admin = true OR p.user_type = 'admin')
    )
  );

DROP POLICY IF EXISTS home_promo_tiles_public_select ON public.home_promo_tiles;
CREATE POLICY home_promo_tiles_public_select
  ON public.home_promo_tiles
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_active = true
      AND EXISTS (
        SELECT 1 FROM public.home_promo_sections s
        WHERE s.id = section_id
          AND s.is_active = true
          AND (s.starts_at IS NULL OR s.starts_at <= now())
          AND (s.ends_at IS NULL OR s.ends_at > now())
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
        AND (p.is_admin = true OR p.user_type = 'admin')
    )
  );

COMMIT;
