-- Phase 1: Store Cash Wallet (`₹`), Top-ups, Gift Card -> Wallet claims,
-- atomic Checkout spend, and automatic Order Cancellation restoration.

BEGIN;

-- 1. Wallet balance table
CREATE TABLE IF NOT EXISTS public.wallet_accounts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance numeric(12,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Immutable passbook ledger
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('credit', 'debit')),
  source text NOT NULL CHECK (
    source IN (
      'topup',
      'gift_card_claim',
      'order_payment',
      'order_cancel_restore',
      'order_refund',
      'order_edit_refund',
      'admin_adjustment'
    )
  ),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  balance_before numeric(12,2) NOT NULL CHECK (balance_before >= 0),
  balance_after numeric(12,2) NOT NULL CHECK (balance_after >= 0),
  reference_type text,
  reference_id text,
  note text,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_transactions_user_created_idx
  ON public.wallet_transactions (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS wallet_tx_idempotency_idx
  ON public.wallet_transactions (user_id, source, reference_type, reference_id)
  WHERE reference_id IS NOT NULL;

-- 3. Pending & completed Razorpay wallet top-ups
CREATE TABLE IF NOT EXISTS public.wallet_topups (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount >= 100 AND amount <= 25000),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  provider_order_id text NOT NULL UNIQUE,
  provider_payment_id text UNIQUE,
  wallet_transaction_id uuid REFERENCES public.wallet_transactions(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. RLS & direct-write lockouts
ALTER TABLE public.wallet_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_topups ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.wallet_accounts, public.wallet_transactions, public.wallet_topups FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.wallet_accounts, public.wallet_transactions TO authenticated;
GRANT ALL ON public.wallet_accounts, public.wallet_transactions, public.wallet_topups TO service_role;

DROP POLICY IF EXISTS wallet_accounts_select_own ON public.wallet_accounts;
CREATE POLICY wallet_accounts_select_own ON public.wallet_accounts
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS wallet_transactions_select_own ON public.wallet_transactions;
CREATE POLICY wallet_transactions_select_own ON public.wallet_transactions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 5. Allow 'wallet_topup' in financial_payment_uses.purpose
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.financial_payment_uses'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%purpose%'
  LOOP
    EXECUTE format('ALTER TABLE public.financial_payment_uses DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.financial_payment_uses
  ADD CONSTRAINT financial_payment_uses_purpose_check
  CHECK (purpose IN ('checkout', 'gift_card', 'wallet_topup'));

-- 6. Orders column + financial write guard
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS wallet_discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (wallet_discount_amount >= 0);

CREATE OR REPLACE FUNCTION public.protect_checkout_finances() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'DELETE') THEN
    RAISE EXCEPTION 'Checkout writes require an authorized server operation';
  END IF;
  IF ROW(NEW.status, NEW.order_type, NEW.checkout_key, NEW.checkout_request_hash, NEW.user_id, NEW.total,
         NEW.payment_status, NEW.payment_method, NEW.razorpay_payment_id, NEW.promo_discount_amount,
         NEW.bxgy_discount_amount, NEW.gift_card_discount, NEW.coin_discount_amount, NEW.wallet_discount_amount,
         NEW.shipping_price)
     IS DISTINCT FROM
     ROW(OLD.status, OLD.order_type, OLD.checkout_key, OLD.checkout_request_hash, OLD.user_id, OLD.total,
         OLD.payment_status, OLD.payment_method, OLD.razorpay_payment_id, OLD.promo_discount_amount,
         OLD.bxgy_discount_amount, OLD.gift_card_discount, OLD.coin_discount_amount, OLD.wallet_discount_amount,
         OLD.shipping_price)
  THEN
    RAISE EXCEPTION 'Checkout financial fields require an authorized server operation';
  END IF;
  RETURN NEW;
END $$;

-- 7. Service-only RPC: activate a Razorpay-verified wallet top-up
CREATE OR REPLACE FUNCTION public.activate_paid_wallet_topup(
  p_topup_id uuid,
  p_user_id uuid,
  p_payment_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  topup public.wallet_topups%ROWTYPE;
  bal_before numeric(12,2);
  bal_after numeric(12,2);
  tx_id uuid;
BEGIN
  IF p_topup_id IS NULL OR p_user_id IS NULL OR nullif(trim(p_payment_id), '') IS NULL THEN
    RAISE EXCEPTION 'Invalid wallet top-up confirmation';
  END IF;

  SELECT * INTO topup
  FROM public.wallet_topups
  WHERE id = p_topup_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet top-up request not found';
  END IF;

  IF topup.wallet_transaction_id IS NOT NULL THEN
    IF topup.provider_payment_id IS DISTINCT FROM p_payment_id THEN
      RAISE EXCEPTION 'Wallet top-up already paid with another payment';
    END IF;
    SELECT balance INTO bal_after FROM public.wallet_accounts WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'transaction_id', topup.wallet_transaction_id,
      'amount', topup.amount,
      'balance', coalesce(bal_after, 0),
      'replayed', true
    );
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('payment:' || p_payment_id, 0));
  IF EXISTS (SELECT 1 FROM public.financial_payment_uses WHERE payment_id = p_payment_id)
     OR EXISTS (SELECT 1 FROM public.orders WHERE razorpay_payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'Payment already used';
  END IF;

  INSERT INTO public.wallet_accounts (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO bal_before
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  bal_after := round(bal_before + topup.amount, 2);
  IF bal_after > 50000 THEN
    RAISE EXCEPTION 'Store wallet balance cannot exceed ₹50,000';
  END IF;

  INSERT INTO public.wallet_transactions (
    user_id, kind, source, amount, balance_before, balance_after,
    reference_type, reference_id, note, actor_id
  )
  VALUES (
    p_user_id, 'credit', 'topup', topup.amount, bal_before, bal_after,
    'wallet_topup', topup.id::text, 'Added money via Razorpay', p_user_id
  )
  RETURNING id INTO tx_id;

  UPDATE public.wallet_accounts
  SET balance = bal_after, updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.financial_payment_uses (payment_id, user_id, purpose, reference_id, created_at)
  VALUES (p_payment_id, p_user_id, 'wallet_topup', topup.id, now());

  UPDATE public.wallet_topups
  SET provider_payment_id = p_payment_id, wallet_transaction_id = tx_id
  WHERE id = topup.id;

  RETURN jsonb_build_object(
    'transaction_id', tx_id,
    'amount', topup.amount,
    'balance', bal_after,
    'replayed', false
  );
END $$;

-- 8. Service-only RPC: claim an active gift card directly into store wallet
CREATE OR REPLACE FUNCTION public.claim_gift_card_to_wallet(
  p_user_id uuid,
  p_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  gc public.gift_cards%ROWTYPE;
  bal_before numeric(12,2);
  bal_after numeric(12,2);
  tx_id uuid;
  claim_amount numeric(12,2);
BEGIN
  IF p_user_id IS NULL OR nullif(trim(p_code), '') IS NULL THEN
    RAISE EXCEPTION 'Enter a valid gift card code';
  END IF;

  SELECT * INTO gc
  FROM public.gift_cards
  WHERE code = upper(trim(p_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gift card not found';
  END IF;
  IF gc.status <> 'active' THEN
    RAISE EXCEPTION 'Gift card is no longer active';
  END IF;
  IF gc.expires_at IS NOT NULL AND gc.expires_at <= now() THEN
    RAISE EXCEPTION 'Gift card has expired';
  END IF;

  claim_amount := round(coalesce(gc.remaining_balance, 0), 2);
  IF claim_amount <= 0 THEN
    RAISE EXCEPTION 'Gift card has no remaining balance';
  END IF;

  INSERT INTO public.wallet_accounts (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO bal_before
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  bal_after := round(bal_before + claim_amount, 2);
  IF bal_after > 50000 THEN
    RAISE EXCEPTION 'Claiming this gift card would exceed the ₹50,000 wallet limit';
  END IF;

  INSERT INTO public.wallet_transactions (
    user_id, kind, source, amount, balance_before, balance_after,
    reference_type, reference_id, note, actor_id
  )
  VALUES (
    p_user_id, 'credit', 'gift_card_claim', claim_amount, bal_before, bal_after,
    'gift_card', gc.id::text, 'Claimed gift card ' || gc.code, p_user_id
  )
  RETURNING id INTO tx_id;

  UPDATE public.wallet_accounts
  SET balance = bal_after, updated_at = now()
  WHERE user_id = p_user_id;

  UPDATE public.gift_cards
  SET remaining_balance = 0, status = 'redeemed', updated_at = now()
  WHERE id = gc.id;

  RETURN jsonb_build_object(
    'transaction_id', tx_id,
    'code', gc.code,
    'amount', claim_amount,
    'balance', bal_after
  );
END $$;

-- 9. Update commit_secure_checkout to enforce & deduct wallet_discount_amount,
-- preserve pickup, personal promo, active catalog checks, and ₹0 wallet payments
CREATE OR REPLACE FUNCTION public.commit_secure_checkout(
  p_user_id uuid,
  p_key uuid,
  p_hash text,
  p_order jsonb,
  p_items jsonb,
  p_stock jsonb,
  p_promotions jsonb,
  p_gift_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  existing public.orders%ROWTYPE;
  new_id uuid;
  entry record;
  stock_now integer;
  coins integer;
  gift_amount numeric;
  wallet_amount numeric(12,2);
  wallet_before numeric(12,2);
  wallet_after numeric(12,2);
  gc public.gift_cards%ROWTYPE;
  balance_now integer;
  rule_record record;
  payment_id text;
  item_total numeric;
  promo_record record;
  v_order_type text;
  v_method text;
  v_status text;
  v_total numeric;
BEGIN
  IF p_user_id IS NULL OR p_key IS NULL OR p_hash IS NULL OR length(p_hash) <> 64 THEN
    RAISE EXCEPTION 'Invalid checkout identity';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('checkout-user:' || p_user_id::text, 0));

  SELECT * INTO existing FROM public.orders WHERE user_id = p_user_id AND checkout_key = p_key;
  IF FOUND THEN
    IF existing.checkout_request_hash IS DISTINCT FROM p_hash THEN
      RAISE EXCEPTION 'Checkout key was already used for different details';
    END IF;
    RETURN jsonb_build_object('order_id', existing.id, 'replayed', true);
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 201 THEN
    RAISE EXCEPTION 'Invalid checkout items';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) i
    WHERE (i->>'quantity')::integer < 1 OR (i->>'quantity')::integer > 1000 OR (i->>'unit_price')::numeric < 0
  ) THEN
    RAISE EXCEPTION 'Invalid checkout quantity or price';
  END IF;

  -- Active product visibility guard
  PERFORM 1 FROM public.products WHERE id IN (
    SELECT (i->>'product_id')::uuid FROM jsonb_array_elements(p_items) i
    UNION
    SELECT v.product_id FROM public.product_variants v
    JOIN jsonb_array_elements(p_stock) s ON v.id = (s->>'id')::uuid
    WHERE s->>'source' = 'variant'
  ) ORDER BY id FOR SHARE;

  IF EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.status IS DISTINCT FROM 'active'
      AND p.id IN (
        SELECT (i->>'product_id')::uuid FROM jsonb_array_elements(p_items) i
        UNION
        SELECT v.product_id FROM public.product_variants v
        JOIN jsonb_array_elements(p_stock) s ON v.id = (s->>'id')::uuid
        WHERE s->>'source' = 'variant'
      )
  ) THEN
    RAISE EXCEPTION 'A product is no longer available. Refresh your bag.';
  END IF;

  v_order_type := coalesce(nullif(p_order->>'order_type', ''), 'delivery');
  IF v_order_type NOT IN ('delivery', 'pickup') THEN
    RAISE EXCEPTION 'Invalid fulfillment option';
  END IF;
  IF v_order_type = 'pickup' AND COALESCE((p_order->>'shipping_price')::numeric, 0) <> 0 THEN
    RAISE EXCEPTION 'Store pickup has no shipping charge';
  END IF;

  coins := COALESCE((p_order->>'coin_discount_amount')::integer, 0);
  gift_amount := round(COALESCE((p_order->>'gift_card_discount')::numeric, 0), 2);
  wallet_amount := round(COALESCE((p_order->>'wallet_discount_amount')::numeric, 0), 2);
  v_total := (p_order->>'total')::numeric;

  IF coins < 0 OR gift_amount < 0 OR wallet_amount < 0 OR v_total < 0 THEN
    RAISE EXCEPTION 'Invalid checkout amounts';
  END IF;

  SELECT COALESCE(sum(round((i->>'unit_price')::numeric * (i->>'quantity')::integer, 2)), 0)
  INTO item_total
  FROM jsonb_array_elements(p_items) i;

  IF v_total <> greatest(
    0,
    round(
      item_total
      - COALESCE((p_order->>'promo_discount_amount')::numeric, 0)
      - COALESCE((p_order->>'bxgy_discount_amount')::numeric, 0)
      - gift_amount
      - wallet_amount
      - coins
      + COALESCE((p_order->>'shipping_price')::numeric, 0),
      2
    )
  ) THEN
    RAISE EXCEPTION 'Checkout total is inconsistent';
  END IF;

  IF jsonb_array_length(p_promotions) > 0 AND nullif(p_order->>'promo_code', '') IS NOT NULL THEN
    RAISE EXCEPTION 'Coupons cannot be combined with automatic offers';
  END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(p_items) i WHERE coalesce((i->>'is_gift')::boolean, false)) > 1
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) i WHERE (i->>'is_gift')::boolean AND (i->>'quantity')::integer <> 1) THEN
    RAISE EXCEPTION 'Only one fixed gift is allowed per order';
  END IF;
  IF p_order->'offer_snapshot' IS NOT NULL
     AND (SELECT coalesce(sum((i->>'line_discount_amount')::numeric), 0) FROM jsonb_array_elements(p_items) i)
         <> (p_order->>'promo_discount_amount')::numeric + (p_order->>'bxgy_discount_amount')::numeric THEN
    RAISE EXCEPTION 'Discount allocations do not match order savings';
  END IF;

  payment_id := nullif(p_order->>'razorpay_payment_id', '');
  v_method := p_order->>'payment_method';
  v_status := p_order->>'payment_status';

  IF v_method = 'razorpay' THEN
    IF payment_id IS NULL OR v_status <> 'paid' THEN
      RAISE EXCEPTION 'Verified payment required';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('payment:' || payment_id, 0));
    IF EXISTS (SELECT 1 FROM public.orders WHERE razorpay_payment_id = payment_id) THEN
      RAISE EXCEPTION 'Payment already used';
    END IF;
  ELSIF v_method = 'wallet' THEN
    IF v_total <> 0 OR v_status <> 'paid' OR payment_id IS NOT NULL OR (wallet_amount + gift_amount + coins) <= 0 THEN
      RAISE EXCEPTION 'Invalid wallet payment state';
    END IF;
  ELSIF v_method <> 'COD' OR v_status <> 'unpaid' OR payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF coins > 0 THEN
    SELECT balance INTO balance_now FROM public.loyalty_points WHERE user_id = p_user_id FOR UPDATE;
    IF NOT FOUND OR balance_now < coins THEN
      RAISE EXCEPTION 'Insufficient M Coins';
    END IF;
  END IF;

  IF gift_amount > 0 THEN
    SELECT * INTO gc FROM public.gift_cards WHERE code = upper(p_gift_code) FOR UPDATE;
    IF NOT FOUND OR gc.status <> 'active' OR gc.remaining_balance < gift_amount
       OR (gc.expires_at IS NOT NULL AND gc.expires_at <= now()) THEN
      RAISE EXCEPTION 'Gift card balance is no longer available';
    END IF;
  END IF;

  IF wallet_amount > 0 THEN
    SELECT balance INTO wallet_before FROM public.wallet_accounts WHERE user_id = p_user_id FOR UPDATE;
    IF NOT FOUND OR wallet_before < wallet_amount THEN
      RAISE EXCEPTION 'Insufficient Store Wallet balance';
    END IF;
  END IF;

  FOR entry IN SELECT DISTINCT value->>'kind' AS kind, (value->>'id')::uuid AS id FROM jsonb_array_elements(p_promotions) ORDER BY 1, 2 LOOP
    IF entry.kind = 'bxgy' THEN
      SELECT is_active, starts_at, expires_at, usage_limit, used_count, once_per_user
      INTO rule_record FROM public.buy_x_get_y WHERE id = entry.id FOR UPDATE;
    ELSIF entry.kind = 'gift' THEN
      SELECT is_active, starts_at, expires_at, usage_limit, used_count, once_per_user
      INTO rule_record FROM public.free_gifts WHERE id = entry.id FOR UPDATE;
    ELSE
      RAISE EXCEPTION 'Invalid promotion';
    END IF;
    IF NOT FOUND OR NOT rule_record.is_active OR rule_record.starts_at > now() OR rule_record.expires_at <= now()
       OR (rule_record.usage_limit IS NOT NULL AND rule_record.used_count >= rule_record.usage_limit) THEN
      RAISE EXCEPTION 'Promotion is no longer available';
    END IF;
    IF rule_record.once_per_user AND EXISTS (
      SELECT 1 FROM public.checkout_promotion_uses WHERE user_id = p_user_id AND kind = entry.kind AND promotion_id = entry.id
    ) THEN
      RAISE EXCEPTION 'Promotion already claimed';
    END IF;
  END LOOP;

  IF nullif(p_order->>'promo_code', '') IS NOT NULL THEN
    SELECT * INTO promo_record FROM public.promo_codes WHERE code = upper(p_order->>'promo_code') FOR UPDATE;
    IF NOT FOUND OR NOT promo_record.is_active
       OR (promo_record.starts_at IS NOT NULL AND promo_record.starts_at > now())
       OR (promo_record.expires_at IS NOT NULL AND promo_record.expires_at <= now())
       OR (promo_record.usage_limit IS NOT NULL AND promo_record.used_count >= promo_record.usage_limit) THEN
      RAISE EXCEPTION 'Promo code is no longer available';
    END IF;
    IF promo_record.assigned_user_id IS NOT NULL AND promo_record.assigned_user_id <> p_user_id THEN
      RAISE EXCEPTION 'Promo code is not valid for this account';
    END IF;
    IF promo_record.once_per_user AND EXISTS (
      SELECT 1 FROM public.promo_redemptions WHERE promo_id = promo_record.id AND user_id = p_user_id
    ) THEN
      RAISE EXCEPTION 'Promo code already used';
    END IF;
  END IF;

  FOR entry IN
    SELECT value->>'source' AS source, (value->>'id')::uuid AS id, sum((value->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_stock)
    GROUP BY 1, 2 ORDER BY 1, 2
  LOOP
    IF entry.quantity < 1 THEN RAISE EXCEPTION 'Invalid stock quantity'; END IF;
    IF entry.source = 'variant' THEN
      SELECT stock INTO stock_now FROM public.product_variants WHERE id = entry.id FOR UPDATE;
      IF NOT FOUND OR stock_now < entry.quantity THEN RAISE EXCEPTION 'Insufficient product stock'; END IF;
      UPDATE public.product_variants SET stock = stock - entry.quantity WHERE id = entry.id;
    ELSIF entry.source = 'gift_products' THEN
      SELECT stock INTO stock_now FROM public.gift_products WHERE id = entry.id FOR UPDATE;
      IF NOT FOUND OR stock_now < entry.quantity THEN RAISE EXCEPTION 'Insufficient gift stock'; END IF;
      UPDATE public.gift_products SET stock = stock - entry.quantity WHERE id = entry.id;
    ELSE
      RAISE EXCEPTION 'Invalid stock source';
    END IF;
  END LOOP;

  INSERT INTO public.orders (
    user_id, status, order_type, payment_status, payment_method, razorpay_payment_id, total,
    shipping_price, shipping_label, shipping_method_id, shipping_address, promo_code,
    promo_discount_amount, bxgy_discount_amount, gift_card_discount, coin_discount_amount,
    wallet_discount_amount, checkout_key, checkout_request_hash, offer_snapshot
  )
  VALUES (
    p_user_id, 'pending', v_order_type, v_status, v_method, payment_id, v_total,
    (p_order->>'shipping_price')::numeric, p_order->>'shipping_label',
    (nullif(p_order->>'shipping_method_id', ''))::uuid, p_order->'shipping_address',
    nullif(p_order->>'promo_code', ''), (p_order->>'promo_discount_amount')::numeric,
    (p_order->>'bxgy_discount_amount')::numeric, gift_amount, coins,
    wallet_amount, p_key, p_hash, p_order->'offer_snapshot'
  )
  RETURNING id INTO new_id;

  INSERT INTO public.order_items (
    order_id, product_id, product_variant_id, gift_product_id, product_name, variant_title,
    quantity, unit_price, mrp, is_gift, line_discount_amount, promotion_allocations
  )
  SELECT
    new_id, (i->>'product_id')::uuid, (i->>'product_variant_id')::uuid, (i->>'gift_product_id')::uuid,
    i->>'product_name', i->>'variant_title', (i->>'quantity')::integer, (i->>'unit_price')::numeric,
    (i->>'mrp')::numeric, (i->>'is_gift')::boolean, (i->>'line_discount_amount')::numeric,
    coalesce(i->'promotion_allocations', '[]'::jsonb)
  FROM jsonb_array_elements(p_items) i;

  IF payment_id IS NOT NULL THEN
    INSERT INTO public.financial_payment_uses VALUES (payment_id, p_user_id, 'checkout', new_id, now());
  END IF;

  IF gift_amount > 0 THEN
    INSERT INTO public.gift_card_redemptions (gift_card_id, order_id, amount) VALUES (gc.id, new_id, gift_amount);
  END IF;

  IF wallet_amount > 0 THEN
    wallet_after := round(wallet_before - wallet_amount, 2);
    UPDATE public.wallet_accounts SET balance = wallet_after, updated_at = now() WHERE user_id = p_user_id;
    INSERT INTO public.wallet_transactions (
      user_id, kind, source, amount, balance_before, balance_after,
      reference_type, reference_id, note, actor_id
    )
    VALUES (
      p_user_id, 'debit', 'order_payment', wallet_amount, wallet_before, wallet_after,
      'order', new_id::text, 'Paid at checkout', p_user_id
    );
  END IF;

  IF coins > 0 THEN
    INSERT INTO public.loyalty_transactions (user_id, type, amount, reference_type, reference_id, status, note)
    VALUES (p_user_id, 'spend', coins, 'order', new_id, 'available', 'M Coins redeemed at checkout');
  END IF;

  INSERT INTO public.loyalty_points (user_id, balance, lifetime_earned, tier)
  VALUES (p_user_id, 0, 0, 'bronze') ON CONFLICT (user_id) DO NOTHING;

  IF floor(v_total / 100) > 0 THEN
    INSERT INTO public.loyalty_transactions (user_id, type, amount, reference_type, reference_id, status, note)
    VALUES (p_user_id, 'earn', floor(v_total / 100)::integer, 'order', new_id, 'pending', 'M Coins pending order fulfillment');
  END IF;

  FOR entry IN SELECT DISTINCT value->>'kind' AS kind, (value->>'id')::uuid AS id FROM jsonb_array_elements(p_promotions) LOOP
    INSERT INTO public.checkout_promotion_uses (order_id, user_id, kind, promotion_id) VALUES (new_id, p_user_id, entry.kind, entry.id);
    IF entry.kind = 'bxgy' THEN
      UPDATE public.buy_x_get_y SET used_count = used_count + 1 WHERE id = entry.id;
    ELSE
      UPDATE public.free_gifts SET used_count = used_count + 1 WHERE id = entry.id;
    END IF;
  END LOOP;

  IF nullif(p_order->>'promo_code', '') IS NOT NULL THEN
    UPDATE public.promo_codes SET used_count = used_count + 1 WHERE id = promo_record.id;
    INSERT INTO public.promo_redemptions (promo_id, user_id, order_id) VALUES (promo_record.id, p_user_id, new_id);
  END IF;

  RETURN jsonb_build_object('order_id', new_id, 'replayed', false);
END $$;

-- 10. Restore spent Store Wallet credit when cancelling an order
CREATE OR REPLACE FUNCTION public.reconcile_cancelled_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  item record;
  debit record;
  earned integer;
  tx_ids uuid[];
  restored_promo_id uuid;
  w_amount numeric(12,2);
  w_before numeric(12,2);
  w_after numeric(12,2);
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Order is not cancelled';
  END IF;
  IF o.cancellation_reconciled_at IS NOT NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.promotion_refund_requests WHERE order_id = p_order_id AND status = 'reserved') THEN
    RAISE EXCEPTION 'Finish the pending item refund before cancelling';
  END IF;

  PERFORM 1 FROM public.loyalty_points WHERE user_id = o.user_id FOR UPDATE;
  SELECT coalesce(sum(amount) FILTER (WHERE status = 'available'), 0), array_agg(id)
  INTO earned, tx_ids
  FROM public.loyalty_transactions
  WHERE reference_id = o.id AND reference_type = 'order' AND type IN ('earn', 'bonus') AND status IN ('pending', 'available');

  UPDATE public.loyalty_transactions SET status = 'cancelled' WHERE id = ANY(tx_ids);
  UPDATE public.loyalty_points
  SET balance = greatest(0, balance - earned), lifetime_earned = greatest(0, lifetime_earned - earned)
  WHERE user_id = o.user_id;

  PERFORM public.reverse_order_coin_redemption(o.id, false);

  FOR debit IN SELECT gift_card_id, sum(amount) AS amount FROM public.gift_card_redemptions WHERE order_id = o.id GROUP BY gift_card_id LOOP
    UPDATE public.gift_cards
    SET remaining_balance = least(original_balance, remaining_balance + debit.amount),
        status = CASE WHEN status = 'redeemed' THEN 'active' ELSE status END,
        updated_at = now()
    WHERE id = debit.gift_card_id;
  END LOOP;

  w_amount := round(coalesce(o.wallet_discount_amount, 0), 2);
  IF w_amount > 0 THEN
    INSERT INTO public.wallet_accounts (user_id, balance) VALUES (o.user_id, 0) ON CONFLICT (user_id) DO NOTHING;
    SELECT balance INTO w_before FROM public.wallet_accounts WHERE user_id = o.user_id FOR UPDATE;
    IF NOT EXISTS (
      SELECT 1 FROM public.wallet_transactions
      WHERE user_id = o.user_id AND source = 'order_cancel_restore' AND reference_type = 'order' AND reference_id = o.id::text
    ) THEN
      w_after := round(w_before + w_amount, 2);
      INSERT INTO public.wallet_transactions (
        user_id, kind, source, amount, balance_before, balance_after,
        reference_type, reference_id, note, actor_id
      )
      VALUES (
        o.user_id, 'credit', 'order_cancel_restore', w_amount, w_before, w_after,
        'order', o.id::text, 'Returned from cancelled order', o.user_id
      );
      UPDATE public.wallet_accounts SET balance = w_after, updated_at = now() WHERE user_id = o.user_id;
    END IF;
    IF o.payment_method = 'wallet' THEN
      UPDATE public.orders SET payment_status = 'refunded' WHERE id = o.id;
    END IF;
  END IF;

  DELETE FROM public.promo_redemptions pr
  USING public.promo_codes pc
  WHERE pr.order_id = o.id
    AND pr.promo_id = pc.id
    AND pc.assigned_user_id IS NOT NULL
  RETURNING pr.promo_id INTO restored_promo_id;

  IF restored_promo_id IS NOT NULL THEN
    UPDATE public.promo_codes SET used_count = greatest(0, used_count - 1) WHERE id = restored_promo_id;
  END IF;

  FOR item IN SELECT id, quantity FROM public.order_items WHERE order_id = o.id ORDER BY id LOOP
    PERFORM public.restore_order_item_inventory(item.id, item.quantity);
  END LOOP;

  UPDATE public.orders SET cancellation_reconciled_at = now() WHERE id = o.id;
END $$;

REVOKE ALL ON FUNCTION public.activate_paid_wallet_topup(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_gift_card_to_wallet(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commit_secure_checkout(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_cancelled_order(uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.activate_paid_wallet_topup(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_gift_card_to_wallet(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_secure_checkout(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_cancelled_order(uuid) TO service_role;

COMMIT;
