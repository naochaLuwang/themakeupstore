-- Store pickup checkout support + persistent user notifications inbox

-- 1. Persistent in-app notifications inbox
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  type text NOT NULL DEFAULT 'general' CHECK (type IN ('order', 'promo', 'reward', 'broadcast', 'general')),
  link_url text,
  image_url text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created
  ON public.user_notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread
  ON public.user_notifications (user_id)
  WHERE is_read = false;

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_notifications TO authenticated;
GRANT UPDATE (is_read) ON public.user_notifications TO authenticated;
GRANT ALL ON public.user_notifications TO service_role;

DROP POLICY IF EXISTS user_notifications_select_own ON public.user_notifications;
CREATE POLICY user_notifications_select_own
  ON public.user_notifications
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_notifications_update_own_read ON public.user_notifications;
CREATE POLICY user_notifications_update_own_read
  ON public.user_notifications
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 2. Record referral bonus notification alongside M Coin credit
CREATE OR REPLACE FUNCTION public.grant_referral_reward_on_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ref_row public.referrals%ROWTYPE;
BEGIN
  IF NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('delivered', 'picked_up')
     OR NEW.cancellation_started_at IS NOT NULL
     OR NEW.payment_status = 'refunded' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO ref_row
  FROM public.referrals
  WHERE referred_user_id = NEW.user_id
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = ref_row.referrer_id AND deleted_at IS NULL
  ) THEN
    UPDATE public.referrals
    SET status = 'cancelled'
    WHERE id = ref_row.id;
    RETURN NEW;
  END IF;

  IF ref_row.referrer_coins > 0 THEN
    INSERT INTO public.loyalty_points (user_id, balance, lifetime_earned, tier)
    VALUES (ref_row.referrer_id, 0, 0, 'bronze')
    ON CONFLICT (user_id) DO NOTHING;

    PERFORM 1 FROM public.loyalty_points WHERE user_id = ref_row.referrer_id FOR UPDATE;

    INSERT INTO public.loyalty_transactions (
      user_id, type, amount, reference_type, reference_id, status, note
    ) VALUES (
      ref_row.referrer_id,
      'bonus',
      ref_row.referrer_coins,
      'referral',
      NEW.id,
      'available',
      'Invite & Earn bonus for friend''s delivered order'
    );

    INSERT INTO public.user_notifications (
      user_id, title, body, type, link_url
    ) VALUES (
      ref_row.referrer_id,
      'You earned ' || ref_row.referrer_coins || ' M Coins!',
      'Your friend completed their first purchase. ' || ref_row.referrer_coins || ' M Coins are now in your wallet.',
      'reward',
      '/profile/invite'
    );
  END IF;

  UPDATE public.referrals
  SET status = 'rewarded',
      qualifying_order_id = NEW.id,
      rewarded_at = now()
  WHERE id = ref_row.id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_referral_reward_on_order() FROM PUBLIC, anon, authenticated;

-- 3. Support store pickup (order_type = 'pickup', nullable shipping_method_id, 0 shipping price) in commit_secure_checkout
CREATE OR REPLACE FUNCTION public.commit_secure_checkout(p_user_id uuid,p_key uuid,p_hash text,p_order jsonb,p_items jsonb,p_stock jsonb,p_promotions jsonb,p_gift_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  existing public.orders%ROWTYPE; new_id uuid; entry record; stock_now integer;
  coins integer; gift_amount numeric; gc public.gift_cards%ROWTYPE; balance_now integer;
  rule_record record; payment_id text; item_total numeric; promo_record record;
  v_order_type text;
BEGIN
  IF p_user_id IS NULL OR p_key IS NULL OR p_hash IS NULL OR length(p_hash)<>64 THEN RAISE EXCEPTION 'Invalid checkout identity'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('checkout-user:'||p_user_id::text,0));
  SELECT * INTO existing FROM public.orders WHERE user_id=p_user_id AND checkout_key=p_key;
  IF FOUND THEN
    IF existing.checkout_request_hash IS DISTINCT FROM p_hash THEN RAISE EXCEPTION 'Checkout key was already used for different details'; END IF;
    RETURN jsonb_build_object('order_id',existing.id,'replayed',true);
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)<1 OR jsonb_array_length(p_items)>201 THEN RAISE EXCEPTION 'Invalid checkout items'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_items) i WHERE (i->>'quantity')::integer<1 OR (i->>'quantity')::integer>1000 OR (i->>'unit_price')::numeric<0) THEN RAISE EXCEPTION 'Invalid checkout quantity or price'; END IF;

  v_order_type := coalesce(nullif(p_order->>'order_type',''), 'delivery');
  IF v_order_type NOT IN ('delivery', 'pickup') THEN RAISE EXCEPTION 'Invalid fulfillment option'; END IF;
  IF v_order_type = 'pickup' AND COALESCE((p_order->>'shipping_price')::numeric, 0) <> 0 THEN
    RAISE EXCEPTION 'Store pickup has no shipping charge';
  END IF;

  coins:=COALESCE((p_order->>'coin_discount_amount')::integer,0);
  gift_amount:=COALESCE((p_order->>'gift_card_discount')::numeric,0);
  IF coins<0 OR gift_amount<0 OR (p_order->>'total')::numeric<0 THEN RAISE EXCEPTION 'Invalid checkout amounts'; END IF;
  SELECT COALESCE(sum(round((i->>'unit_price')::numeric*(i->>'quantity')::integer,2)),0) INTO item_total FROM jsonb_array_elements(p_items) i;
  IF (p_order->>'total')::numeric <> greatest(0,round(item_total-COALESCE((p_order->>'promo_discount_amount')::numeric,0)-COALESCE((p_order->>'bxgy_discount_amount')::numeric,0)-gift_amount-coins+COALESCE((p_order->>'shipping_price')::numeric,0),2)) THEN RAISE EXCEPTION 'Checkout total is inconsistent'; END IF;

  IF jsonb_array_length(p_promotions)>0 AND nullif(p_order->>'promo_code','') IS NOT NULL THEN RAISE EXCEPTION 'Coupons cannot be combined with automatic offers'; END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(p_items) i WHERE coalesce((i->>'is_gift')::boolean,false))>1 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_items) i WHERE (i->>'is_gift')::boolean AND (i->>'quantity')::integer<>1) THEN RAISE EXCEPTION 'Only one fixed gift is allowed per order'; END IF;
  IF p_order->'offer_snapshot' IS NOT NULL AND (SELECT coalesce(sum((i->>'line_discount_amount')::numeric),0) FROM jsonb_array_elements(p_items) i)<>(p_order->>'promo_discount_amount')::numeric+(p_order->>'bxgy_discount_amount')::numeric THEN RAISE EXCEPTION 'Discount allocations do not match order savings'; END IF;

  payment_id:=nullif(p_order->>'razorpay_payment_id','');
  IF p_order->>'payment_method'='razorpay' THEN
    IF payment_id IS NULL OR p_order->>'payment_status'<>'paid' THEN RAISE EXCEPTION 'Verified payment required'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('payment:'||payment_id,0));
    IF EXISTS(SELECT 1 FROM public.orders WHERE razorpay_payment_id=payment_id) THEN RAISE EXCEPTION 'Payment already used'; END IF;
  ELSIF p_order->>'payment_method'<>'COD' OR p_order->>'payment_status'<>'unpaid' OR payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF coins>0 THEN
    SELECT balance INTO balance_now FROM public.loyalty_points WHERE user_id=p_user_id FOR UPDATE;
    IF NOT FOUND OR balance_now<coins THEN RAISE EXCEPTION 'Insufficient M Coins'; END IF;
  END IF;
  IF gift_amount>0 THEN
    SELECT * INTO gc FROM public.gift_cards WHERE code=upper(p_gift_code) FOR UPDATE;
    IF NOT FOUND OR gc.status<>'active' OR gc.remaining_balance<gift_amount OR (gc.expires_at IS NOT NULL AND gc.expires_at<=now()) THEN RAISE EXCEPTION 'Gift card balance is no longer available'; END IF;
  END IF;

  FOR entry IN SELECT DISTINCT value->>'kind' AS kind,(value->>'id')::uuid AS id FROM jsonb_array_elements(p_promotions) ORDER BY 1,2 LOOP
    IF entry.kind='bxgy' THEN
      SELECT is_active,starts_at,expires_at,usage_limit,used_count,once_per_user INTO rule_record FROM public.buy_x_get_y WHERE id=entry.id FOR UPDATE;
    ELSIF entry.kind='gift' THEN
      SELECT is_active,starts_at,expires_at,usage_limit,used_count,once_per_user INTO rule_record FROM public.free_gifts WHERE id=entry.id FOR UPDATE;
    ELSE RAISE EXCEPTION 'Invalid promotion'; END IF;
    IF NOT FOUND OR NOT rule_record.is_active OR rule_record.starts_at>now() OR rule_record.expires_at<=now() OR (rule_record.usage_limit IS NOT NULL AND rule_record.used_count>=rule_record.usage_limit) THEN RAISE EXCEPTION 'Promotion is no longer available'; END IF;
    IF rule_record.once_per_user AND EXISTS(SELECT 1 FROM public.checkout_promotion_uses WHERE user_id=p_user_id AND kind=entry.kind AND promotion_id=entry.id) THEN RAISE EXCEPTION 'Promotion already claimed'; END IF;
  END LOOP;

  IF nullif(p_order->>'promo_code','') IS NOT NULL THEN
    SELECT * INTO promo_record FROM public.promo_codes WHERE code=upper(p_order->>'promo_code') FOR UPDATE;
    IF NOT FOUND OR NOT promo_record.is_active OR (promo_record.starts_at IS NOT NULL AND promo_record.starts_at>now()) OR (promo_record.expires_at IS NOT NULL AND promo_record.expires_at<=now()) OR (promo_record.usage_limit IS NOT NULL AND promo_record.used_count>=promo_record.usage_limit) THEN RAISE EXCEPTION 'Promo code is no longer available'; END IF;
    IF promo_record.assigned_user_id IS NOT NULL AND promo_record.assigned_user_id<>p_user_id THEN RAISE EXCEPTION 'Promo code is not valid for this account'; END IF;
    IF promo_record.once_per_user AND EXISTS(SELECT 1 FROM public.promo_redemptions WHERE promo_id=promo_record.id AND user_id=p_user_id) THEN RAISE EXCEPTION 'Promo code already used'; END IF;
  END IF;

  FOR entry IN SELECT value->>'source' AS source,(value->>'id')::uuid AS id,sum((value->>'quantity')::integer)::integer AS quantity FROM jsonb_array_elements(p_stock) GROUP BY 1,2 ORDER BY 1,2 LOOP
    IF entry.quantity<1 THEN RAISE EXCEPTION 'Invalid stock quantity'; END IF;
    IF entry.source='variant' THEN
      SELECT stock INTO stock_now FROM public.product_variants WHERE id=entry.id FOR UPDATE;
      IF NOT FOUND OR stock_now<entry.quantity THEN RAISE EXCEPTION 'Insufficient product stock'; END IF;
      UPDATE public.product_variants SET stock=stock-entry.quantity WHERE id=entry.id;
    ELSIF entry.source='gift_products' THEN
      SELECT stock INTO stock_now FROM public.gift_products WHERE id=entry.id FOR UPDATE;
      IF NOT FOUND OR stock_now<entry.quantity THEN RAISE EXCEPTION 'Insufficient gift stock'; END IF;
      UPDATE public.gift_products SET stock=stock-entry.quantity WHERE id=entry.id;
    ELSE RAISE EXCEPTION 'Invalid stock source'; END IF;
  END LOOP;

  INSERT INTO public.orders(user_id,status,order_type,payment_status,payment_method,razorpay_payment_id,total,shipping_price,shipping_label,shipping_method_id,shipping_address,promo_code,promo_discount_amount,bxgy_discount_amount,gift_card_discount,coin_discount_amount,checkout_key,checkout_request_hash,offer_snapshot)
  VALUES(p_user_id,'pending',v_order_type,p_order->>'payment_status',p_order->>'payment_method',payment_id,(p_order->>'total')::numeric,(p_order->>'shipping_price')::numeric,p_order->>'shipping_label',(nullif(p_order->>'shipping_method_id',''))::uuid,p_order->'shipping_address',nullif(p_order->>'promo_code',''),(p_order->>'promo_discount_amount')::numeric,(p_order->>'bxgy_discount_amount')::numeric,gift_amount,coins,p_key,p_hash,p_order->'offer_snapshot')
  RETURNING id INTO new_id;
  INSERT INTO public.order_items(order_id,product_id,product_variant_id,gift_product_id,product_name,variant_title,quantity,unit_price,mrp,is_gift,line_discount_amount,promotion_allocations)
  SELECT new_id,(i->>'product_id')::uuid,(i->>'product_variant_id')::uuid,(i->>'gift_product_id')::uuid,i->>'product_name',i->>'variant_title',(i->>'quantity')::integer,(i->>'unit_price')::numeric,(i->>'mrp')::numeric,(i->>'is_gift')::boolean,(i->>'line_discount_amount')::numeric,coalesce(i->'promotion_allocations','[]'::jsonb) FROM jsonb_array_elements(p_items) i;
  IF payment_id IS NOT NULL THEN INSERT INTO public.financial_payment_uses VALUES(payment_id,p_user_id,'checkout',new_id,now()); END IF;
  IF gift_amount>0 THEN INSERT INTO public.gift_card_redemptions(gift_card_id,order_id,amount) VALUES(gc.id,new_id,gift_amount); END IF;
  IF coins>0 THEN
    INSERT INTO public.loyalty_transactions(user_id,type,amount,reference_type,reference_id,status,note)
    VALUES(p_user_id,'spend',coins,'order',new_id,'available','M Coins redeemed at checkout');
  END IF;
  INSERT INTO public.loyalty_points(user_id,balance,lifetime_earned,tier) VALUES(p_user_id,0,0,'bronze') ON CONFLICT(user_id) DO NOTHING;
  IF floor((p_order->>'total')::numeric/100)>0 THEN
    INSERT INTO public.loyalty_transactions(user_id,type,amount,reference_type,reference_id,status,note)
    VALUES(p_user_id,'earn',floor((p_order->>'total')::numeric/100)::integer,'order',new_id,'pending','M Coins pending order fulfillment');
  END IF;
  FOR entry IN SELECT DISTINCT value->>'kind' AS kind,(value->>'id')::uuid AS id FROM jsonb_array_elements(p_promotions) LOOP
    INSERT INTO public.checkout_promotion_uses(order_id,user_id,kind,promotion_id) VALUES(new_id,p_user_id,entry.kind,entry.id);
    IF entry.kind='bxgy' THEN UPDATE public.buy_x_get_y SET used_count=used_count+1 WHERE id=entry.id;
    ELSE UPDATE public.free_gifts SET used_count=used_count+1 WHERE id=entry.id; END IF;
  END LOOP;
  IF nullif(p_order->>'promo_code','') IS NOT NULL THEN
    UPDATE public.promo_codes SET used_count=used_count+1 WHERE id=promo_record.id;
    INSERT INTO public.promo_redemptions(promo_id,user_id,order_id) VALUES(promo_record.id,p_user_id,new_id);
  END IF;
  RETURN jsonb_build_object('order_id',new_id,'replayed',false);
END $$;

REVOKE ALL ON FUNCTION public.commit_secure_checkout(uuid,uuid,text,jsonb,jsonb,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_secure_checkout(uuid,uuid,text,jsonb,jsonb,jsonb,jsonb,text) TO service_role;
