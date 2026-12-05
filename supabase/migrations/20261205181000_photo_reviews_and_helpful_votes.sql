-- Photo reviews, purchased shade tags, and helpful vote tracking

ALTER TABLE public.product_reviews
  ADD COLUMN IF NOT EXISTS variant_title text,
  ADD COLUMN IF NOT EXISTS photo_urls text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS helpful_count integer NOT NULL DEFAULT 0 CHECK (helpful_count >= 0);

CREATE TABLE IF NOT EXISTS public.review_helpful_votes (
  review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_review_helpful_votes_user
  ON public.review_helpful_votes (user_id, review_id);

ALTER TABLE public.review_helpful_votes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.review_helpful_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.review_helpful_votes TO authenticated;
GRANT ALL ON public.review_helpful_votes TO service_role;

DROP POLICY IF EXISTS review_helpful_votes_select_own ON public.review_helpful_votes;
CREATE POLICY review_helpful_votes_select_own
  ON public.review_helpful_votes
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.toggle_review_helpful(p_review_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_voted boolean;
  v_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Please sign in to vote on reviews';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.product_reviews
    WHERE id = p_review_id AND is_approved = true
  ) THEN
    RAISE EXCEPTION 'Review not found';
  END IF;

  DELETE FROM public.review_helpful_votes
  WHERE review_id = p_review_id AND user_id = v_user_id;

  IF FOUND THEN
    v_voted := false;
    UPDATE public.product_reviews
    SET helpful_count = GREATEST(0, COALESCE(helpful_count, 0) - 1)
    WHERE id = p_review_id
    RETURNING helpful_count INTO v_count;
  ELSE
    v_voted := true;
    INSERT INTO public.review_helpful_votes (review_id, user_id)
    VALUES (p_review_id, v_user_id);

    UPDATE public.product_reviews
    SET helpful_count = COALESCE(helpful_count, 0) + 1
    WHERE id = p_review_id
    RETURNING helpful_count INTO v_count;
  END IF;

  RETURN jsonb_build_object('voted', v_voted, 'helpful_count', COALESCE(v_count, 0));
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_review_helpful(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_review_helpful(uuid) TO authenticated, service_role;
