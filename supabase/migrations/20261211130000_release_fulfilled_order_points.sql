-- Standalone fulfillment loyalty release hotfix. Safe to reapply; the later
-- financial security migration contains the same function definition.
CREATE OR REPLACE FUNCTION public.release_fulfilled_order_points(p_order_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE owner_id uuid; order_state text; tx record; balance_now integer; released integer:=0;
BEGIN
  SELECT user_id,status INTO owner_id,order_state FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND OR order_state NOT IN ('delivered','picked_up') THEN RAISE EXCEPTION 'Points can only be released for fulfilled orders'; END IF;
  SELECT balance INTO balance_now FROM public.loyalty_points WHERE user_id=owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loyalty account not found'; END IF;
  FOR tx IN SELECT id,amount FROM public.loyalty_transactions WHERE user_id=owner_id AND reference_id=p_order_id AND reference_type='order' AND type='earn' AND status='pending' ORDER BY id FOR UPDATE LOOP
    -- Pending transactions contain an old snapshot; rebase it under the balance lock.
    UPDATE public.loyalty_transactions SET balance_before=balance_now,balance_after=balance_now+tx.amount,status='available',order_delivered_at=now() WHERE id=tx.id;
    balance_now:=balance_now+tx.amount;
    released:=released+tx.amount;
  END LOOP;
  RETURN released;
END $$;

REVOKE ALL ON FUNCTION public.release_fulfilled_order_points(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.release_fulfilled_order_points(uuid) TO service_role;
