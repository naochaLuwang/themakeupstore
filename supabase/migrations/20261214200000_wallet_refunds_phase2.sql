-- Phase 2: Instant Store Wallet (`₹`) Refunds
-- Supports:
-- 1. Partial item refunds (`reserve_promotion_refund` / `finish_promotion_refund` + `order_refunds`)
-- 2. Self-service customer return requests (`return_requests.preferred_refund_method` + `refund_return_request_to_wallet`)
-- 3. Order-edit refund settlements (`order_edit_settlements` method `'wallet'`)

BEGIN;

-- 1. Return-request refund preference & wallet transaction trace
ALTER TABLE public.return_requests
  ADD COLUMN IF NOT EXISTS preferred_refund_method text NOT NULL DEFAULT 'original'
    CHECK (preferred_refund_method IN ('original', 'wallet'));

ALTER TABLE public.return_requests
  ADD COLUMN IF NOT EXISTS refund_wallet_transaction_id uuid
    REFERENCES public.wallet_transactions(id);

-- 2. Allow 'wallet' in promotion_refund_requests.method, order_refunds.refund_method,
--    and order_edit_settlements.method
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.promotion_refund_requests'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%method%'
  LOOP
    EXECUTE format('ALTER TABLE public.promotion_refund_requests DROP CONSTRAINT %I', c.conname);
  END LOOP;

  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.order_refunds'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%refund_method%'
  LOOP
    EXECUTE format('ALTER TABLE public.order_refunds DROP CONSTRAINT %I', c.conname);
  END LOOP;

  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.order_edit_settlements'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%method%'
  LOOP
    EXECUTE format('ALTER TABLE public.order_edit_settlements DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.promotion_refund_requests
  ADD CONSTRAINT promotion_refund_requests_method_check
  CHECK (method IN ('razorpay', 'gpay', 'wallet'));

ALTER TABLE public.order_refunds
  ADD CONSTRAINT order_refunds_refund_method_check
  CHECK (refund_method IN ('razorpay', 'gpay', 'wallet'));

ALTER TABLE public.order_edit_settlements
  ADD CONSTRAINT order_edit_settlements_method_check
  CHECK (method IN ('cash', 'upi', 'bank', 'razorpay', 'wallet'));

-- 3. Internal idempotent wallet credit helper for refunds (service-only)
CREATE OR REPLACE FUNCTION public._credit_wallet_for_refund(
  p_user_id uuid,
  p_source text,
  p_amount numeric,
  p_reference_type text,
  p_reference_id text,
  p_note text,
  p_actor uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_amt numeric(12,2);
  v_before numeric(12,2);
  v_after numeric(12,2);
  v_tx_id uuid;
BEGIN
  v_amt := round(coalesce(p_amount, 0)::numeric, 2);
  IF v_amt <= 0 THEN
    RETURN NULL;
  END IF;
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Store Wallet refunds require a registered customer account';
  END IF;
  IF p_source NOT IN ('order_refund', 'order_edit_refund') THEN
    RAISE EXCEPTION 'Invalid wallet refund source';
  END IF;

  INSERT INTO public.wallet_accounts (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_before
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  SELECT id INTO v_tx_id
  FROM public.wallet_transactions
  WHERE user_id = p_user_id
    AND source = p_source
    AND reference_type = p_reference_type
    AND reference_id = p_reference_id
  LIMIT 1;

  IF FOUND THEN
    RETURN v_tx_id;
  END IF;

  v_after := round((v_before + v_amt)::numeric, 2);

  INSERT INTO public.wallet_transactions (
    user_id,
    kind,
    source,
    amount,
    balance_before,
    balance_after,
    reference_type,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    p_user_id,
    'credit',
    p_source,
    v_amt,
    v_before,
    v_after,
    p_reference_type,
    p_reference_id,
    p_note,
    p_actor
  )
  ON CONFLICT (user_id, source, reference_type, reference_id)
    WHERE reference_id IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NOT NULL THEN
    UPDATE public.wallet_accounts
    SET balance = v_after, updated_at = now()
    WHERE user_id = p_user_id;
  ELSE
    SELECT id INTO v_tx_id
    FROM public.wallet_transactions
    WHERE user_id = p_user_id
      AND source = p_source
      AND reference_type = p_reference_type
      AND reference_id = p_reference_id
    LIMIT 1;
  END IF;

  RETURN v_tx_id;
END;
$$;

REVOKE ALL ON FUNCTION public._credit_wallet_for_refund(uuid, text, numeric, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._credit_wallet_for_refund(uuid, text, numeric, text, text, text, uuid) TO service_role;

-- 4. Partial item refunds: support 'wallet' + wallet-paid orders in reserve_promotion_refund & finish_promotion_refund
CREATE OR REPLACE FUNCTION public.reserve_promotion_refund(
  p_order_id uuid,
  p_key uuid,
  p_items jsonb,
  p_method text,
  p_actor uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  existing public.promotion_refund_requests%ROWTYPE;
  item public.order_items%ROWTYPE;
  selected jsonb;
  subtotal numeric := 0;
  net numeric;
  refund numeric;
  planned jsonb := '[]';
  rid uuid;
  v_paid_total numeric;
  v_refunded_total numeric;
  v_non_wallet_refunded numeric;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  SELECT * INTO existing FROM public.promotion_refund_requests WHERE request_key = p_key;
  IF FOUND THEN
    IF existing.order_id <> p_order_id OR existing.items->'selection' IS DISTINCT FROM p_items OR existing.method <> p_method THEN
      RAISE EXCEPTION 'Refund key was already used for different items';
    END IF;
    RETURN to_jsonb(existing) || jsonb_build_object('payment_id', o.razorpay_payment_id);
  END IF;

  IF o.cancellation_started_at IS NOT NULL THEN RAISE EXCEPTION 'Cancellation is in progress'; END IF;
  IF o.status = 'cancelled' OR o.payment_status NOT IN ('paid', 'partially_refunded') THEN
    RAISE EXCEPTION 'Order is not eligible for an item refund';
  END IF;
  IF coalesce(o.coin_discount_amount, 0) > 0 OR coalesce(o.gift_card_discount, 0) > 0 THEN
    RAISE EXCEPTION 'Orders using coins or gift-card credit require a full cancellation or a reviewed credit refund';
  END IF;
  IF EXISTS (SELECT 1 FROM public.promotion_refund_requests WHERE order_id = p_order_id AND status = 'reserved') THEN
    RAISE EXCEPTION 'A refund is awaiting confirmation. Retry the original refund before starting another.';
  END IF;
  IF p_method NOT IN ('razorpay', 'gpay', 'wallet')
     OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1
     OR jsonb_array_length(p_items) > 200
     OR (SELECT count(DISTINCT value->>'itemId') FROM jsonb_array_elements(p_items)) <> jsonb_array_length(p_items)
  THEN
    RAISE EXCEPTION 'Invalid refund selection';
  END IF;

  IF p_method = 'wallet' AND o.user_id IS NULL THEN
    RAISE EXCEPTION 'Store Wallet refunds require a registered customer account';
  END IF;

  FOR selected IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO item FROM public.order_items WHERE id = (selected->>'itemId')::uuid AND order_id = o.id FOR UPDATE;
    IF NOT FOUND OR selected->>'quantity' !~ '^[1-9][0-9]{0,3}$' OR (selected->>'quantity')::integer > item.quantity - item.refunded_quantity THEN
      RAISE EXCEPTION 'Invalid refund quantity';
    END IF;
    IF item.line_discount_amount IS NULL THEN
      RAISE EXCEPTION 'This older discounted order needs its allocations reviewed before refunding';
    END IF;
    net := greatest(0, item.unit_price * item.quantity - item.line_discount_amount);
    refund := round(net * (item.refunded_quantity + (selected->>'quantity')::integer) / item.quantity, 2)
            - round(net * item.refunded_quantity / item.quantity, 2);
    subtotal := subtotal + refund;
    planned := planned || jsonb_build_array(jsonb_build_object(
      'itemId', item.id,
      'quantity', (selected->>'quantity')::integer,
      'amount', refund,
      'previous_quantity', item.refunded_quantity
    ));
  END LOOP;

  v_paid_total := round(coalesce(o.total, 0) + coalesce(o.wallet_discount_amount, 0), 2);
  SELECT coalesce(sum(amount), 0) INTO v_refunded_total FROM public.order_refunds WHERE order_id = o.id;
  IF subtotal + v_refunded_total > v_paid_total THEN
    RAISE EXCEPTION 'Refund would exceed the amount paid';
  END IF;

  IF p_method IN ('razorpay', 'gpay') THEN
    SELECT coalesce(sum(amount), 0) INTO v_non_wallet_refunded
    FROM public.order_refunds
    WHERE order_id = o.id AND refund_method <> 'wallet';
    IF subtotal + v_non_wallet_refunded > coalesce(o.total, 0) THEN
      RAISE EXCEPTION 'Cash/gateway refund exceeds the non-wallet amount paid; refund the remainder to Store Wallet';
    END IF;
  END IF;

  INSERT INTO public.promotion_refund_requests (order_id, request_key, items, amount, method, actor_id, reason)
  VALUES (o.id, p_key, jsonb_build_object('selection', p_items, 'plan', planned), subtotal, p_method, p_actor, p_reason)
  RETURNING id INTO rid;

  RETURN (
    SELECT to_jsonb(r) || jsonb_build_object('payment_id', o.razorpay_payment_id)
    FROM public.promotion_refund_requests r
    WHERE id = rid
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_promotion_refund(p_request_id uuid, p_transaction_id text)
RETURNS numeric
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  r public.promotion_refund_requests%ROWTYPE;
  o public.orders%ROWTYPE;
  line jsonb;
  v_txn_id text;
  v_paid_total numeric;
BEGIN
  SELECT * INTO o
  FROM public.orders
  WHERE id = (SELECT order_id FROM public.promotion_refund_requests WHERE id = p_request_id)
  FOR UPDATE;

  SELECT * INTO r FROM public.promotion_refund_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund not found'; END IF;
  IF r.status = 'complete' THEN RETURN r.amount; END IF;

  v_txn_id := nullif(trim(coalesce(p_transaction_id, '')), '');
  IF r.method = 'wallet' AND v_txn_id IS NULL THEN
    v_txn_id := 'WALLET-' || r.id::text;
  END IF;
  IF r.amount > 0 AND v_txn_id IS NULL THEN
    RAISE EXCEPTION 'Refund confirmation is required';
  END IF;

  IF r.method = 'wallet' AND r.amount > 0 THEN
    PERFORM public._credit_wallet_for_refund(
      o.user_id,
      'order_refund',
      r.amount,
      'order_refund',
      r.id::text,
      coalesce(
        nullif(trim(r.reason), ''),
        'Item refund credited to Store Wallet for order #' || upper(left(o.id::text, 8))
      ),
      r.actor_id
    );
  END IF;

  FOR line IN SELECT value FROM jsonb_array_elements(r.items->'plan') LOOP
    UPDATE public.order_items
    SET refunded_quantity = refunded_quantity + (line->>'quantity')::integer,
        refunded_amount = refunded_amount + (line->>'amount')::numeric
    WHERE id = (line->>'itemId')::uuid
      AND refunded_quantity = (line->>'previous_quantity')::integer;
    IF NOT FOUND THEN RAISE EXCEPTION 'Refund allocation changed'; END IF;
    PERFORM public.restore_order_item_inventory(
      (line->>'itemId')::uuid,
      (line->>'previous_quantity')::integer + (line->>'quantity')::integer
    );
  END LOOP;

  INSERT INTO public.order_refunds (order_id, amount, reason, refund_method, transaction_id, processed_by)
  VALUES (r.order_id, r.amount, r.reason, r.method, v_txn_id, r.actor_id);

  v_paid_total := round(coalesce(o.total, 0) + coalesce(o.wallet_discount_amount, 0), 2);
  UPDATE public.orders
  SET payment_status = CASE
        WHEN coalesce((SELECT sum(amount) FROM public.order_refunds WHERE order_id = r.order_id), 0) >= v_paid_total
          THEN 'refunded'
        ELSE 'partially_refunded'
      END,
      updated_at = now()
  WHERE id = r.order_id;

  UPDATE public.promotion_refund_requests
  SET status = 'complete', transaction_id = v_txn_id
  WHERE id = r.id;

  RETURN r.amount;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_promotion_refund(uuid, uuid, jsonb, text, uuid, text), public.finish_promotion_refund(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_promotion_refund(uuid, uuid, jsonb, text, uuid, text), public.finish_promotion_refund(uuid, text) TO service_role;

-- Keep amended-order refund guards safe when wallet refunds are issued
CREATE OR REPLACE FUNCTION public.guard_amended_refund()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  gateway_available numeric;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = NEW.order_id FOR UPDATE;
  IF o.edit_version > 0 THEN
    IF o.edit_balance_due > 0
       OR o.edit_refund_due > 0
       OR EXISTS (SELECT 1 FROM public.order_edit_settlements WHERE order_id = o.id AND status = 'reserved')
    THEN
      RAISE EXCEPTION 'Settle the order amendment balance before starting an item refund';
    END IF;
    IF NEW.amount > (o.edit_paid_amount + CASE WHEN NEW.method = 'wallet' THEN coalesce(o.wallet_discount_amount, 0) ELSE 0 END) THEN
      RAISE EXCEPTION 'Refund exceeds the remaining amount paid';
    END IF;
    IF NEW.method = 'razorpay' AND NEW.amount > 0 THEN
      SELECT CASE WHEN before_state->>'payment_status' = 'paid' AND before_state->>'payment_method' = 'razorpay' THEN (before_state->>'total')::numeric ELSE 0 END
      INTO gateway_available
      FROM public.order_amendments
      WHERE order_id = o.id AND kind = 'edit'
      ORDER BY created_at, id
      LIMIT 1;
      gateway_available := coalesce(gateway_available, 0)
        - coalesce((SELECT sum(amount) FROM public.order_edit_settlements WHERE order_id = o.id AND method = 'razorpay' AND kind = 'refund' AND status = 'complete'), 0)
        - coalesce((SELECT sum(amount) FROM public.order_refunds WHERE order_id = o.id AND refund_method = 'razorpay'), 0);
      IF o.razorpay_payment_id IS NULL OR NEW.amount > gateway_available THEN
        RAISE EXCEPTION 'The original Razorpay payment cannot cover this item refund. Record a manual refund for the additional cash or UPI receipt instead';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_amended_item_refund()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.orders
  SET edit_paid_amount = greatest(0, coalesce(edit_paid_amount, 0) - NEW.amount)
  WHERE id = NEW.order_id AND edit_version > 0;
  RETURN NEW;
END;
$$;

-- 5. Instant Store Wallet refund for approved self-service return requests
CREATE OR REPLACE FUNCTION public.refund_return_request_to_wallet(
  p_return_id uuid,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  req public.return_requests%ROWTYPE;
  o public.orders%ROWTYPE;
  item public.order_items%ROWTYPE;
  v_net numeric;
  v_refund numeric := 0;
  v_prior_refunds numeric := 0;
  v_paid_cap numeric := 0;
  v_tx_id uuid;
  v_txn_ref text;
  v_note text;
BEGIN
  SELECT * INTO req FROM public.return_requests WHERE id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Return request not found'; END IF;

  IF req.status = 'refunded' THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_refunded', true,
      'transaction_id', req.transaction_id,
      'wallet_transaction_id', req.refund_wallet_transaction_id
    );
  END IF;

  IF req.status <> 'approved' OR req.request_type <> 'return' THEN
    RAISE EXCEPTION 'Only approved return requests can be refunded to Store Wallet';
  END IF;

  SELECT * INTO o FROM public.orders WHERE id = req.order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF o.user_id IS NULL THEN
    RAISE EXCEPTION 'Store Wallet refunds require a registered customer account';
  END IF;

  IF EXISTS (SELECT 1 FROM public.promotion_refund_requests WHERE order_id = o.id AND status = 'reserved') THEN
    RAISE EXCEPTION 'Finish the pending item refund on this order first';
  END IF;

  -- Locate matching order item line (prefer exact variant match, then product match with remaining qty)
  SELECT * INTO item
  FROM public.order_items
  WHERE order_id = o.id
    AND (
      (req.product_variant_id IS NOT NULL AND product_variant_id = req.product_variant_id)
      OR (req.product_variant_id IS NULL AND product_id = req.product_id)
    )
    AND quantity > coalesce(refunded_quantity, 0)
  ORDER BY (product_variant_id = req.product_variant_id) DESC NULLS LAST, id
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No refundable quantity remains on this order item';
  END IF;

  IF item.line_discount_amount IS NOT NULL THEN
    v_net := greatest(0, item.unit_price * item.quantity - item.line_discount_amount);
    v_refund := round(v_net * (coalesce(item.refunded_quantity, 0) + 1) / item.quantity, 2)
              - round(v_net * coalesce(item.refunded_quantity, 0) / item.quantity, 2);
  ELSE
    v_refund := greatest(0, round(coalesce(item.unit_price, 0)::numeric, 2));
  END IF;

  SELECT coalesce(sum(amount), 0) INTO v_prior_refunds
  FROM public.order_refunds
  WHERE order_id = o.id;

  v_paid_cap := round(greatest(0, coalesce(o.total, 0) + coalesce(o.wallet_discount_amount, 0) - v_prior_refunds), 2);
  v_refund := least(v_refund, v_paid_cap);
  v_txn_ref := CASE WHEN v_refund > 0 THEN 'WALLET-' || req.id::text ELSE 'WALLET-ZERO-' || req.id::text END;

  IF v_refund > 0 THEN
    v_tx_id := public._credit_wallet_for_refund(
      o.user_id,
      'order_refund',
      v_refund,
      'return_request',
      req.id::text,
      'Return refund credited to Store Wallet for order #' || upper(left(o.id::text, 8)),
      p_actor
    );
  END IF;

  UPDATE public.order_items
  SET refunded_quantity = coalesce(refunded_quantity, 0) + 1,
      refunded_amount = coalesce(refunded_amount, 0) + v_refund
  WHERE id = item.id;

  PERFORM public.restore_order_item_inventory(item.id, coalesce(item.refunded_quantity, 0) + 1);

  INSERT INTO public.order_refunds (order_id, amount, reason, refund_method, transaction_id, processed_by)
  VALUES (
    o.id,
    v_refund,
    'Return request #' || left(req.id::text, 8) || ' refunded to Store Wallet',
    'wallet',
    v_txn_ref,
    p_actor
  );

  IF o.payment_status IN ('paid', 'partially_refunded') THEN
    UPDATE public.orders
    SET payment_status = CASE
          WHEN (v_prior_refunds + v_refund) >= round(coalesce(o.total, 0) + coalesce(o.wallet_discount_amount, 0), 2)
            THEN 'refunded'
          ELSE 'partially_refunded'
        END,
        updated_at = now()
    WHERE id = o.id;
  END IF;

  UPDATE public.return_requests
  SET status = 'refunded',
      transaction_id = v_txn_ref,
      refund_wallet_transaction_id = v_tx_id
  WHERE id = req.id;

  v_note := CASE
    WHEN v_refund > 0 THEN 'Credited ₹' || trim(to_char(v_refund, 'FM999999990.00')) || ' to Store Wallet · ' || v_txn_ref
    ELSE 'Return closed (₹0 cash refund) · ' || v_txn_ref
  END;

  INSERT INTO public.return_status_logs (return_request_id, status, note)
  VALUES (req.id, 'refunded', v_note);

  RETURN jsonb_build_object(
    'success', true,
    'amount', v_refund,
    'transaction_id', v_txn_ref,
    'wallet_transaction_id', v_tx_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refund_return_request_to_wallet(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_return_request_to_wallet(uuid, uuid) TO service_role;

-- 6. Order-edit settlements: allow 'wallet' refund settlements
CREATE OR REPLACE FUNCTION public.reserve_order_edit_settlement(
  p_order_id uuid,
  p_key uuid,
  p_actor uuid,
  p_kind text,
  p_method text,
  p_amount numeric,
  p_reason text,
  p_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  r public.order_edit_settlements%ROWTYPE;
  due numeric;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.edit_version = 0 THEN
    RAISE EXCEPTION 'This order has no amendment balance';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor AND (is_admin OR user_type = 'admin'))
     AND NOT coalesce(o.user_id = p_actor AND o.status = 'cancelled' AND p_kind = 'refund' AND p_method = 'razorpay', false)
  THEN
    RAISE EXCEPTION 'An administrator is required';
  END IF;

  SELECT * INTO r FROM public.order_edit_settlements WHERE request_key = p_key;
  IF FOUND THEN
    IF r.order_id <> o.id
       OR r.kind <> p_kind
       OR r.method <> p_method
       OR r.amount <> p_amount
       OR r.reason <> p_reason
       OR (r.method NOT IN ('razorpay', 'wallet') AND r.reference IS DISTINCT FROM nullif(trim(p_reference), ''))
    THEN
      RAISE EXCEPTION 'This receipt key was already used for different details';
    END IF;
    RETURN to_jsonb(r) || jsonb_build_object('payment_id', o.razorpay_payment_id);
  END IF;

  IF EXISTS (SELECT 1 FROM public.order_edit_settlements WHERE order_id = o.id AND status = 'reserved')
     OR EXISTS (SELECT 1 FROM public.promotion_refund_requests WHERE order_id = o.id AND status = 'reserved')
  THEN
    RAISE EXCEPTION 'Finish the pending payment or refund first';
  END IF;

  due := CASE WHEN p_kind = 'payment' THEN o.edit_balance_due ELSE o.edit_refund_due END;
  IF p_kind NOT IN ('payment', 'refund')
     OR p_method NOT IN ('cash', 'upi', 'bank', 'razorpay', 'wallet')
     OR p_amount <= 0
     OR p_amount <> round(p_amount, 2)
     OR p_amount > due
     OR length(trim(p_reason)) NOT BETWEEN 3 AND 1000
  THEN
    RAISE EXCEPTION 'Invalid settlement amount or reason';
  END IF;

  IF p_kind = 'payment' AND (p_method IN ('razorpay', 'wallet') OR o.status = 'cancelled' OR o.cancellation_started_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Record an actual cash, UPI or bank receipt for additional payments';
  END IF;
  IF p_method = 'razorpay' AND o.razorpay_payment_id IS NULL THEN
    RAISE EXCEPTION 'No original Razorpay payment is attached';
  END IF;
  IF p_method = 'wallet' AND o.user_id IS NULL THEN
    RAISE EXCEPTION 'Store Wallet refunds require a registered customer account';
  END IF;
  IF p_method NOT IN ('razorpay', 'wallet') AND length(coalesce(trim(p_reference), '')) NOT BETWEEN 3 AND 200 THEN
    RAISE EXCEPTION 'Enter the transaction or cash receipt reference';
  END IF;

  INSERT INTO public.order_edit_settlements (order_id, request_key, actor_id, kind, method, amount, reason, reference)
  VALUES (
    o.id,
    p_key,
    p_actor,
    p_kind,
    p_method,
    p_amount,
    trim(p_reason),
    CASE WHEN p_method IN ('razorpay', 'wallet') THEN NULL ELSE trim(p_reference) END
  )
  RETURNING * INTO r;

  RETURN to_jsonb(r) || jsonb_build_object('payment_id', o.razorpay_payment_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_order_edit_settlement(p_id uuid, p_reference text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  r public.order_edit_settlements%ROWTYPE;
  o public.orders%ROWTYPE;
  next_cash numeric;
  liability numeric;
  refunded numeric;
  v_ref text;
BEGIN
  SELECT * INTO r FROM public.order_edit_settlements WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Settlement not found'; END IF;

  SELECT * INTO o FROM public.orders WHERE id = r.order_id FOR UPDATE;
  SELECT * INTO r FROM public.order_edit_settlements WHERE id = p_id FOR UPDATE;
  IF r.status = 'complete' THEN RETURN; END IF;

  v_ref := nullif(trim(coalesce(p_reference, '')), '');
  IF r.method = 'wallet' AND v_ref IS NULL THEN
    v_ref := 'WALLET-' || r.id::text;
  END IF;

  IF length(coalesce(v_ref, '')) NOT BETWEEN 3 AND 200
     OR (r.method NOT IN ('razorpay', 'wallet') AND r.reference IS DISTINCT FROM v_ref)
  THEN
    RAISE EXCEPTION 'A matching receipt or refund confirmation is required';
  END IF;

  IF r.amount > (CASE WHEN r.kind = 'payment' THEN o.edit_balance_due ELSE o.edit_refund_due END) THEN
    RAISE EXCEPTION 'The outstanding balance changed';
  END IF;

  IF r.method = 'wallet' AND r.kind = 'refund' THEN
    PERFORM public._credit_wallet_for_refund(
      o.user_id,
      'order_edit_refund',
      r.amount,
      'order_edit_settlement',
      r.id::text,
      coalesce(nullif(trim(r.reason), ''), 'Order amendment refund credited to Store Wallet #' || upper(left(o.id::text, 8))),
      r.actor_id
    );
  END IF;

  next_cash := o.edit_paid_amount + CASE WHEN r.kind = 'payment' THEN r.amount ELSE -r.amount END;
  SELECT coalesce(sum(amount), 0) INTO refunded FROM public.order_refunds WHERE order_id = o.id;
  liability := CASE WHEN o.status = 'cancelled' THEN 0 ELSE greatest(0, o.total - refunded) END;

  UPDATE public.orders
  SET edit_paid_amount = next_cash,
      edit_balance_due = greatest(0, liability - next_cash),
      edit_refund_due = greatest(0, next_cash - liability),
      payment_status = CASE
        WHEN o.status = 'cancelled' AND next_cash = 0 THEN 'refunded'
        WHEN next_cash < liability THEN 'unpaid'
        WHEN refunded > 0 THEN 'partially_refunded'
        ELSE 'paid'
      END,
      updated_at = now()
  WHERE id = o.id;

  UPDATE public.order_edit_settlements
  SET status = 'complete',
      reference = v_ref,
      completed_at = now()
  WHERE id = r.id;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_order_edit_settlement(uuid, uuid, uuid, text, text, numeric, text, text), public.finish_order_edit_settlement(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_order_edit_settlement(uuid, uuid, uuid, text, text, numeric, text, text), public.finish_order_edit_settlement(uuid, text) TO service_role;

COMMIT;
