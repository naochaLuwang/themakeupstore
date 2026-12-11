-- Award 20 M Coins atomically with each new storefront product review.
-- The service-only RPC keeps review creation and its reward in one transaction.
CREATE OR REPLACE FUNCTION public.submit_product_review(
  p_user_id uuid,
  p_product_id uuid,
  p_user_name text,
  p_rating integer,
  p_title text,
  p_comment text,
  p_variant_title text,
  p_photo_urls text[],
  p_is_verified boolean
)
RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  new_review_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_product_id IS NULL THEN
    RAISE EXCEPTION 'Invalid product review';
  END IF;
  IF p_rating NOT BETWEEN 1 AND 5 OR length(trim(COALESCE(p_comment, ''))) < 10 THEN
    RAISE EXCEPTION 'Invalid product review';
  END IF;

  -- Serialize attempts for one customer/product even without a unique index on
  -- legacy review data, so concurrent retries cannot create duplicate rewards.
  PERFORM pg_advisory_xact_lock(hashtextextended('product-review:' || p_user_id::text || ':' || p_product_id::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.product_reviews
    WHERE product_id = p_product_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'You have already reviewed this product';
  END IF;

  INSERT INTO public.product_reviews (
    product_id, user_id, user_name, rating, title, comment,
    variant_title, photo_urls, is_verified, is_approved
  ) VALUES (
    p_product_id, p_user_id, p_user_name, p_rating, p_title, p_comment,
    p_variant_title, COALESCE(p_photo_urls, '{}'), COALESCE(p_is_verified, false), false
  )
  RETURNING id INTO new_review_id;

  INSERT INTO public.loyalty_points (user_id, balance, lifetime_earned, tier)
  VALUES (p_user_id, 0, 0, 'bronze')
  ON CONFLICT (user_id) DO NOTHING;
  PERFORM 1 FROM public.loyalty_points WHERE user_id = p_user_id FOR UPDATE;
  IF (SELECT balance::bigint + 20 FROM public.loyalty_points WHERE user_id = p_user_id) > 2147483647
     OR (SELECT lifetime_earned::bigint + 20 FROM public.loyalty_points WHERE user_id = p_user_id) > 2147483647 THEN
    RAISE EXCEPTION 'Reward exceeds the supported balance range';
  END IF;

  INSERT INTO public.loyalty_transactions (
    user_id, type, amount, reference_type, reference_id, status, note
  ) VALUES (
    p_user_id, 'bonus', 20, 'review', new_review_id, 'available', 'Product review reward'
  );

  RETURN new_review_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_product_review(uuid, uuid, text, integer, text, text, text, text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_product_review(uuid, uuid, text, integer, text, text, text, text[], boolean) TO service_role;
GRANT SELECT, INSERT ON public.product_reviews TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.loyalty_points, public.loyalty_transactions TO service_role;

CREATE UNIQUE INDEX IF NOT EXISTS loyalty_review_bonus_unique
  ON public.loyalty_transactions (reference_id)
  WHERE reference_type = 'review' AND type = 'bonus';
