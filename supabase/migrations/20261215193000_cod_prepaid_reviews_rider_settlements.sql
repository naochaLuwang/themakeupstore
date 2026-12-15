-- 1. COD-to-Prepaid atomic conversion (+25 bonus M Coins)
-- 2. Reviewer beauty profile snapshots (skin_type, skin_tone) on product_reviews
-- 3. Rider COD Cash Settlement ledger and atomic settlement RPC

-- ============================================================================
-- 1. Loyalty bonus uniqueness + atomic COD -> Prepaid conversion RPC
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS loyalty_cod_prepaid_bonus_unique
  ON public.loyalty_transactions (reference_id)
  WHERE reference_type = 'order'
    AND type = 'bonus'
    AND note = 'Paid online for COD order (+25 M Coins bonus)';

CREATE OR REPLACE FUNCTION public.complete_cod_to_prepaid(
  p_order_id uuid,
  p_user_id uuid,
  p_razorpay_payment_id text,
  p_paid_amount numeric,
  p_bonus_coins integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  v_payment_id text := trim(COALESCE(p_razorpay_payment_id, ''));
  v_bonus integer := GREATEST(0, COALESCE(p_bonus_coins, 0));
  v_bonus_awarded integer := 0;
  v_bonus_note text := 'Paid online for COD order (+25 M Coins bonus)';
BEGIN
  IF p_order_id IS NULL OR p_user_id IS NULL OR length(v_payment_id) = 0 THEN
    RAISE EXCEPTION 'Invalid payment conversion request';
  END IF;

  SELECT * INTO o
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF o.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Order does not belong to this customer';
  END IF;

  IF o.razorpay_payment_id = v_payment_id AND o.payment_status = 'paid' THEN
    RETURN jsonb_build_object(
      'converted', false,
      'already_paid', true,
      'bonus_awarded', 0
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE razorpay_payment_id = v_payment_id AND id <> p_order_id
  ) THEN
    RAISE EXCEPTION 'Payment reference already attached to another order';
  END IF;

  IF o.status IN ('cancelled', 'delivered', 'picked_up') OR o.cancellation_started_at IS NOT NULL THEN
    RAISE EXCEPTION 'This order can no longer be switched to online payment';
  END IF;

  IF COALESCE(o.edit_version, 0) > 0 THEN
    RAISE EXCEPTION 'Amended orders must be settled through store support';
  END IF;

  IF lower(COALESCE(o.payment_method, '')) <> 'cod' OR o.payment_status <> 'unpaid' THEN
    RAISE EXCEPTION 'Only unpaid COD orders can be converted to prepaid';
  END IF;

  IF COALESCE(o.total, 0) < 1 OR abs(round(o.total, 2) - round(COALESCE(p_paid_amount, 0), 2)) > 0.01 THEN
    RAISE EXCEPTION 'Paid amount does not match order total';
  END IF;

  UPDATE public.orders
  SET payment_method = 'razorpay',
      payment_status = 'paid',
      razorpay_payment_id = v_payment_id,
      updated_at = now()
  WHERE id = p_order_id;

  IF v_bonus > 0 AND NOT EXISTS (
    SELECT 1 FROM public.loyalty_transactions
    WHERE reference_id = p_order_id
      AND reference_type = 'order'
      AND type = 'bonus'
      AND note = v_bonus_note
  ) THEN
    INSERT INTO public.loyalty_points (user_id, balance, lifetime_earned, tier)
    VALUES (p_user_id, 0, 0, 'bronze')
    ON CONFLICT (user_id) DO NOTHING;

    PERFORM 1 FROM public.loyalty_points WHERE user_id = p_user_id FOR UPDATE;

    IF (SELECT balance::bigint + v_bonus FROM public.loyalty_points WHERE user_id = p_user_id) <= 2147483647
       AND (SELECT lifetime_earned::bigint + v_bonus FROM public.loyalty_points WHERE user_id = p_user_id) <= 2147483647 THEN
      INSERT INTO public.loyalty_transactions (
        user_id, type, amount, reference_type, reference_id, status, note
      ) VALUES (
        p_user_id, 'bonus', v_bonus, 'order', p_order_id, 'available', v_bonus_note
      );
      v_bonus_awarded := v_bonus;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'converted', true,
    'already_paid', false,
    'bonus_awarded', v_bonus_awarded
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_cod_to_prepaid(uuid, uuid, text, numeric, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_cod_to_prepaid(uuid, uuid, text, numeric, integer) TO service_role;

-- ============================================================================
-- 2. Snapshot reviewer beauty profile on product_reviews
-- ============================================================================
ALTER TABLE public.product_reviews
  ADD COLUMN IF NOT EXISTS reviewer_skin_type text,
  ADD COLUMN IF NOT EXISTS reviewer_skin_tone text;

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
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  new_review_id uuid;
  v_skin_type text;
  v_skin_tone text;
BEGIN
  IF p_user_id IS NULL OR p_product_id IS NULL THEN
    RAISE EXCEPTION 'Invalid product review';
  END IF;
  IF p_rating NOT BETWEEN 1 AND 5 OR length(trim(COALESCE(p_comment, ''))) < 10 THEN
    RAISE EXCEPTION 'Invalid product review';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('product-review:' || p_user_id::text || ':' || p_product_id::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.product_reviews
    WHERE product_id = p_product_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'You have already reviewed this product';
  END IF;

  SELECT NULLIF(trim(skin_type), ''), NULLIF(trim(skin_tone), '')
  INTO v_skin_type, v_skin_tone
  FROM public.profiles
  WHERE id = p_user_id;

  INSERT INTO public.product_reviews (
    product_id, user_id, user_name, rating, title, comment,
    variant_title, photo_urls, is_verified, is_approved,
    reviewer_skin_type, reviewer_skin_tone
  ) VALUES (
    p_product_id, p_user_id, p_user_name, p_rating, p_title, p_comment,
    p_variant_title, COALESCE(p_photo_urls, '{}'), COALESCE(p_is_verified, false), false,
    v_skin_type, v_skin_tone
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

-- ============================================================================
-- 3. Rider COD Cash Settlement table & atomic RPC
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rider_cod_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  delivery_partner_id uuid NOT NULL REFERENCES public.delivery_partners(id) ON DELETE RESTRICT,
  expected_amount numeric(12,2) NOT NULL CHECK (expected_amount >= 0),
  collected_amount numeric(12,2) NOT NULL CHECK (collected_amount >= 0),
  collection_mode text NOT NULL DEFAULT 'cash' CHECK (collection_mode IN ('cash', 'upi_to_rider', 'short_paid')),
  note text CHECK (note IS NULL OR length(note) <= 500),
  settled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  settled_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rider_cod_settlements_partner_settled
  ON public.rider_cod_settlements (delivery_partner_id, settled_at DESC);

ALTER TABLE public.rider_cod_settlements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rider_cod_settlements FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.rider_cod_settlements TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.rider_cod_settlements TO authenticated;

DROP POLICY IF EXISTS rider_cod_settlements_admin_all ON public.rider_cod_settlements;
CREATE POLICY rider_cod_settlements_admin_all
  ON public.rider_cod_settlements
  FOR ALL
  TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

CREATE OR REPLACE FUNCTION public.settle_rider_cod_order(
  p_order_id uuid,
  p_delivery_partner_id uuid,
  p_collected_amount numeric,
  p_collection_mode text,
  p_note text,
  p_admin_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  v_expected numeric(12,2);
  v_collected numeric(12,2) := round(GREATEST(0, COALESCE(p_collected_amount, 0)), 2);
  v_mode text := COALESCE(NULLIF(trim(p_collection_mode), ''), 'cash');
  v_note text := NULLIF(left(trim(COALESCE(p_note, '')), 500), '');
  v_marked_paid boolean := false;
BEGIN
  IF p_order_id IS NULL OR p_delivery_partner_id IS NULL THEN
    RAISE EXCEPTION 'Order and delivery partner are required';
  END IF;
  IF v_mode NOT IN ('cash', 'upi_to_rider', 'short_paid') THEN
    RAISE EXCEPTION 'Invalid collection mode';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.delivery_partners WHERE id = p_delivery_partner_id) THEN
    RAISE EXCEPTION 'Delivery partner not found';
  END IF;

  SELECT * INTO o
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF o.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot settle a cancelled order';
  END IF;

  v_expected := round(GREATEST(0, COALESCE(o.total, 0)), 2);

  INSERT INTO public.rider_cod_settlements (
    order_id, delivery_partner_id, expected_amount, collected_amount,
    collection_mode, note, settled_by, settled_at, updated_at
  ) VALUES (
    p_order_id, p_delivery_partner_id, v_expected, v_collected,
    v_mode, v_note, p_admin_id, now(), now()
  )
  ON CONFLICT (order_id) DO UPDATE SET
    delivery_partner_id = EXCLUDED.delivery_partner_id,
    expected_amount = EXCLUDED.expected_amount,
    collected_amount = EXCLUDED.collected_amount,
    collection_mode = EXCLUDED.collection_mode,
    note = EXCLUDED.note,
    settled_by = EXCLUDED.settled_by,
    updated_at = now();

  IF o.delivery_partner_id IS DISTINCT FROM p_delivery_partner_id THEN
    UPDATE public.orders
    SET delivery_partner_id = p_delivery_partner_id,
        updated_at = now()
    WHERE id = p_order_id;
  END IF;

  IF o.payment_status = 'unpaid' AND v_mode IN ('cash', 'upi_to_rider') AND v_collected >= v_expected THEN
    UPDATE public.orders
    SET payment_status = 'paid',
        updated_at = now()
    WHERE id = p_order_id;
    v_marked_paid := true;
  END IF;

  RETURN jsonb_build_object(
    'settled', true,
    'order_id', p_order_id,
    'expected_amount', v_expected,
    'collected_amount', v_collected,
    'marked_paid', v_marked_paid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_rider_cod_order(uuid, uuid, numeric, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_rider_cod_order(uuid, uuid, numeric, text, text, uuid) TO service_role;
