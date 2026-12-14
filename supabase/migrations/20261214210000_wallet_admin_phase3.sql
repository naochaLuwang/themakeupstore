-- Phase 3: Admin Store Wallet Ledger & Manual Adjustment Controls
-- Adds idempotent `admin_adjust_wallet_balance` RPC and ledger filter indexes.

BEGIN;

CREATE INDEX IF NOT EXISTS wallet_transactions_source_created_idx
  ON public.wallet_transactions (source, created_at DESC);

CREATE INDEX IF NOT EXISTS wallet_transactions_created_idx
  ON public.wallet_transactions (created_at DESC);

CREATE OR REPLACE FUNCTION public.admin_adjust_wallet_balance(
  p_request_id uuid,
  p_user_id uuid,
  p_actor uuid,
  p_kind text,
  p_amount numeric,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_amt numeric(12,2);
  v_note text;
  v_before numeric(12,2);
  v_after numeric(12,2);
  v_tx public.wallet_transactions%ROWTYPE;
BEGIN
  IF p_request_id IS NULL OR p_user_id IS NULL OR p_actor IS NULL THEN
    RAISE EXCEPTION 'Missing required wallet adjustment identifiers';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_actor
      AND (is_admin = true OR user_type = 'admin')
      AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'An active administrator is required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_user_id
      AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Customer account not found';
  END IF;

  IF p_kind NOT IN ('credit', 'debit') THEN
    RAISE EXCEPTION 'Adjustment kind must be credit or debit';
  END IF;

  v_amt := round(coalesce(p_amount, 0)::numeric, 2);
  IF v_amt <= 0 OR v_amt > 25000 THEN
    RAISE EXCEPTION 'Adjustment amount must be between ₹0.01 and ₹25,000';
  END IF;

  v_note := trim(coalesce(p_note, ''));
  IF length(v_note) < 3 OR length(v_note) > 300 THEN
    RAISE EXCEPTION 'Enter an audit note between 3 and 300 characters';
  END IF;

  INSERT INTO public.wallet_accounts (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_before
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  -- Replay guard for retries with the same request UUID
  SELECT * INTO v_tx
  FROM public.wallet_transactions
  WHERE user_id = p_user_id
    AND source = 'admin_adjustment'
    AND reference_type = 'admin_adjustment'
    AND reference_id = p_request_id::text
  LIMIT 1;

  IF FOUND THEN
    IF v_tx.kind <> p_kind OR v_tx.amount <> v_amt THEN
      RAISE EXCEPTION 'This request ID was already used for different wallet adjustment details';
    END IF;
    RETURN jsonb_build_object(
      'id', v_tx.id,
      'user_id', v_tx.user_id,
      'kind', v_tx.kind,
      'source', v_tx.source,
      'amount', v_tx.amount,
      'balance_before', v_tx.balance_before,
      'balance_after', v_tx.balance_after,
      'note', v_tx.note,
      'created_at', v_tx.created_at,
      'already_processed', true
    );
  END IF;

  IF p_kind = 'credit' THEN
    v_after := round((v_before + v_amt)::numeric, 2);
    IF v_after > 50000 THEN
      RAISE EXCEPTION 'Store Wallet balance cannot exceed ₹50,000 via manual credit';
    END IF;
  ELSE
    IF v_before < v_amt THEN
      RAISE EXCEPTION 'Insufficient Store Wallet balance (available ₹%)', trim(to_char(v_before, 'FM999999990.00'));
    END IF;
    v_after := round((v_before - v_amt)::numeric, 2);
  END IF;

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
    p_kind,
    'admin_adjustment',
    v_amt,
    v_before,
    v_after,
    'admin_adjustment',
    p_request_id::text,
    v_note,
    p_actor
  )
  RETURNING * INTO v_tx;

  UPDATE public.wallet_accounts
  SET balance = v_after,
      updated_at = now()
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'id', v_tx.id,
    'user_id', v_tx.user_id,
    'kind', v_tx.kind,
    'source', v_tx.source,
    'amount', v_tx.amount,
    'balance_before', v_tx.balance_before,
    'balance_after', v_tx.balance_after,
    'note', v_tx.note,
    'created_at', v_tx.created_at,
    'already_processed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_wallet_balance(uuid, uuid, uuid, text, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet_balance(uuid, uuid, uuid, text, numeric, text) TO service_role;

COMMIT;
