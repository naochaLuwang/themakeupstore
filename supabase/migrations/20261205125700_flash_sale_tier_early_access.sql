-- Apply after the earlier financial, flash-sale and rewards-security migrations, before deploying the matching web build.
-- Adds per-campaign tier early-access configuration on flash_sales and keeps loyalty_points.tier synced from delivered/paid orders.
BEGIN;

ALTER TABLE public.flash_sales
  ADD COLUMN IF NOT EXISTS early_access_config jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.flash_sales DROP CONSTRAINT IF EXISTS flash_early_access_valid;
ALTER TABLE public.flash_sales ADD CONSTRAINT flash_early_access_valid CHECK (
  jsonb_typeof(early_access_config) = 'object'
  AND (early_access_config - 'gold_hours' - 'silver_hours') = '{}'::jsonb
  AND (
    NOT (early_access_config ? 'gold_hours')
    OR (
      jsonb_typeof(early_access_config->'gold_hours') = 'number'
      AND (early_access_config->>'gold_hours') ~ '^(0|[1-9][0-9]*)$'
      AND (early_access_config->>'gold_hours')::integer BETWEEN 0 AND 168
    )
  )
  AND (
    NOT (early_access_config ? 'silver_hours')
    OR (
      jsonb_typeof(early_access_config->'silver_hours') = 'number'
      AND (early_access_config->>'silver_hours') ~ '^(0|[1-9][0-9]*)$'
      AND (early_access_config->>'silver_hours')::integer BETWEEN 0 AND 168
    )
  )
  AND COALESCE(
    CASE
      WHEN (early_access_config->>'gold_hours') ~ '^(0|[1-9][0-9]*)$'
        THEN (early_access_config->>'gold_hours')::integer
      ELSE 0
    END,
    0
  ) >= COALESCE(
    CASE
      WHEN (early_access_config->>'silver_hours') ~ '^(0|[1-9][0-9]*)$'
        THEN (early_access_config->>'silver_hours')::integer
      ELSE 0
    END,
    0
  )
);

CREATE OR REPLACE FUNCTION public.sync_user_loyalty_tier(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  qualifying_spend numeric := 0;
  next_tier text := 'bronze';
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_user_id AND deleted_at IS NULL
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.loyalty_points(user_id, balance, lifetime_earned, tier)
  VALUES (p_user_id, 0, 0, 'bronze')
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM 1 FROM public.loyalty_points WHERE user_id = p_user_id FOR UPDATE;

  SELECT COALESCE(SUM(
    GREATEST(
      0,
      o.total
        - COALESCE((SELECT SUM(r.amount) FROM public.order_refunds r WHERE r.order_id = o.id), 0)
        - COALESCE((SELECT SUM(s.amount) FROM public.order_edit_settlements s WHERE s.order_id = o.id AND s.status = 'complete' AND s.kind = 'refund'), 0)
    )
  ), 0)
  INTO qualifying_spend
  FROM public.orders o
  WHERE o.user_id = p_user_id
    AND o.status <> 'cancelled'
    AND o.cancellation_started_at IS NULL
    AND o.payment_status <> 'refunded'
    AND (
      o.status IN ('delivered', 'picked_up')
      OR o.payment_status IN ('paid', 'partially_refunded')
    );

  next_tier := CASE
    WHEN qualifying_spend >= 25000 THEN 'gold'
    WHEN qualifying_spend >= 10000 THEN 'silver'
    ELSE 'bronze'
  END;

  UPDATE public.loyalty_points
  SET tier = next_tier,
      updated_at = now()
  WHERE user_id = p_user_id
    AND tier IS DISTINCT FROM next_tier;

  RETURN next_tier;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_user_loyalty_tier(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_user_loyalty_tier(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.sync_loyalty_tier_on_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.sync_user_loyalty_tier(OLD.user_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    PERFORM public.sync_user_loyalty_tier(OLD.user_id);
  END IF;

  PERFORM public.sync_user_loyalty_tier(NEW.user_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_loyalty_tier_on_order ON public.orders;
CREATE TRIGGER sync_loyalty_tier_on_order
AFTER INSERT OR UPDATE OF user_id, status, payment_status, total, cancellation_started_at OR DELETE
ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.sync_loyalty_tier_on_order();
REVOKE ALL ON FUNCTION public.sync_loyalty_tier_on_order() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_loyalty_tier_on_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_order_id uuid;
  target_user_id uuid;
BEGIN
  target_order_id := COALESCE(NEW.order_id, OLD.order_id);
  SELECT user_id INTO target_user_id FROM public.orders WHERE id = target_order_id;
  IF target_user_id IS NOT NULL THEN
    PERFORM public.sync_user_loyalty_tier(target_user_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS sync_loyalty_tier_on_refund ON public.order_refunds;
CREATE TRIGGER sync_loyalty_tier_on_refund
AFTER INSERT OR UPDATE OR DELETE
ON public.order_refunds
FOR EACH ROW
EXECUTE FUNCTION public.sync_loyalty_tier_on_refund();
REVOKE ALL ON FUNCTION public.sync_loyalty_tier_on_refund() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_loyalty_tier_on_settlement ON public.order_edit_settlements;
CREATE TRIGGER sync_loyalty_tier_on_settlement
AFTER INSERT OR UPDATE OR DELETE
ON public.order_edit_settlements
FOR EACH ROW
EXECUTE FUNCTION public.sync_loyalty_tier_on_refund();

-- Backfill existing loyalty_points tiers from delivered/paid orders.
DO $$
DECLARE
  u record;
BEGIN
  FOR u IN
    SELECT DISTINCT p.id
    FROM public.profiles p
    WHERE p.deleted_at IS NULL
      AND (
        EXISTS (SELECT 1 FROM public.loyalty_points lp WHERE lp.user_id = p.id)
        OR EXISTS (
          SELECT 1 FROM public.orders o
          WHERE o.user_id = p.id
            AND o.status <> 'cancelled'
            AND o.cancellation_started_at IS NULL
            AND o.payment_status <> 'refunded'
            AND (o.status IN ('delivered', 'picked_up') OR o.payment_status IN ('paid', 'partially_refunded'))
        )
      )
  LOOP
    PERFORM public.sync_user_loyalty_tier(u.id);
  END LOOP;
END $$;

COMMIT;
