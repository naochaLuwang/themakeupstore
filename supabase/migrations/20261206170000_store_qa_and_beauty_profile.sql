-- Customer Beauty Profile fields on profiles + Product Q&A table

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS skin_type text,
  ADD COLUMN IF NOT EXISTS skin_tone text,
  ADD COLUMN IF NOT EXISTS skin_concerns text[] NOT NULL DEFAULT '{}'::text[];

GRANT INSERT (skin_type, skin_tone, skin_concerns),
      UPDATE (skin_type, skin_tone, skin_concerns) ON public.profiles TO authenticated;

CREATE TABLE IF NOT EXISTS public.product_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  question text NOT NULL CHECK (char_length(trim(question)) BETWEEN 6 AND 400),
  answer text,
  answered_by text,
  answered_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  answered_at timestamptz,
  is_official boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_questions_product_created
  ON public.product_questions (product_id, is_published, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_questions_user
  ON public.product_questions (user_id, created_at DESC);

ALTER TABLE public.product_questions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.product_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_questions TO anon, authenticated;
GRANT ALL ON public.product_questions TO service_role;

DROP POLICY IF EXISTS product_questions_public_read ON public.product_questions;
CREATE POLICY product_questions_public_read
  ON public.product_questions
  FOR SELECT
  TO anon, authenticated
  USING (
    is_published = true
    OR user_id = (SELECT auth.uid())
    OR (SELECT app_security.current_profile_admin())
  );
