-- Server-authoritative Glow Wheel: configuration, weighted slices, claim audit,
-- exactly-once eligibility, and atomic coin/personal-promo fulfillment.

CREATE TABLE IF NOT EXISTS public.reward_wheel_config (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  is_enabled boolean NOT NULL DEFAULT true,
  monthly_free_spins integer NOT NULL DEFAULT 1 CHECK (monthly_free_spins BETWEEN 0 AND 1),
  order_spin_min_amount numeric NOT NULL DEFAULT 0 CHECK (order_spin_min_amount >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.reward_wheel_slices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  position integer NOT NULL CHECK (position BETWEEN 0 AND 11),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 40),
  reward_type text NOT NULL CHECK (reward_type IN ('coins', 'promo_fixed', 'promo_percent', 'none')),
  reward_value numeric NOT NULL DEFAULT 0 CHECK (reward_value >= 0),
  min_order_amount numeric NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
  expiry_days integer NOT NULL DEFAULT 30 CHECK (expiry_days BETWEEN 1 AND 365),
  weight numeric NOT NULL DEFAULT 1 CHECK (weight > 0),
  color text NOT NULL DEFAULT '#FC2779' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT reward_wheel_slices_position_key UNIQUE (position) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT reward_wheel_slices_reward_check CHECK (
    (reward_type = 'none' AND reward_value = 0)
    OR (reward_type = 'coins' AND reward_value >= 1 AND reward_value = trunc(reward_value))
    OR (reward_type = 'promo_fixed' AND reward_value > 0)
    OR (reward_type = 'promo_percent' AND reward_value > 0 AND reward_value <= 100)
  )
);

CREATE TABLE IF NOT EXISTS public.reward_wheel_spins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  claim_source text NOT NULL CHECK (claim_source IN ('monthly', 'order', 'admin_test')),
  claim_period text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  slice_id uuid REFERENCES public.reward_wheel_slices(id) ON DELETE SET NULL,
  slice_label text NOT NULL,
  reward_type text NOT NULL CHECK (reward_type IN ('coins', 'promo_fixed', 'promo_percent', 'none')),
  reward_value numeric NOT NULL DEFAULT 0 CHECK (reward_value >= 0),
  coins_awarded integer NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  promo_code_id uuid REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  promo_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reward_wheel_spins_claim_shape CHECK (
    (claim_source IN ('monthly', 'admin_test') AND claim_period ~ '^[0-9]{4}-[0-9]{2}$' AND order_id IS NULL)
    OR (claim_source = 'order' AND claim_period IS NULL)
  ),
  CONSTRAINT reward_wheel_spins_reward_link_check CHECK (
    (reward_type = 'coins' AND coins_awarded > 0 AND promo_code_id IS NULL AND promo_code IS NULL)
    OR (reward_type IN ('promo_fixed', 'promo_percent') AND coins_awarded = 0 AND promo_code_id IS NOT NULL AND promo_code IS NOT NULL)
    OR (reward_type = 'none' AND coins_awarded = 0 AND promo_code_id IS NULL AND promo_code IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS reward_wheel_monthly_claim_unique
  ON public.reward_wheel_spins (user_id, claim_period)
  WHERE claim_source = 'monthly';

CREATE UNIQUE INDEX IF NOT EXISTS reward_wheel_order_claim_unique
  ON public.reward_wheel_spins (order_id)
  WHERE claim_source = 'order';

CREATE INDEX IF NOT EXISTS reward_wheel_spins_user_created_idx
  ON public.reward_wheel_spins (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS reward_wheel_spins_created_idx
  ON public.reward_wheel_spins (created_at DESC);

ALTER TABLE public.promo_codes DROP CONSTRAINT IF EXISTS promo_codes_welcome_source_check;
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_welcome_source_check
  CHECK (welcome_source IS NULL OR welcome_source IN ('app_signup', 'referral', 'wheel'));

ALTER TABLE public.loyalty_transactions DROP CONSTRAINT IF EXISTS loyalty_transactions_reference_type_check;
ALTER TABLE public.loyalty_transactions ADD CONSTRAINT loyalty_transactions_reference_type_check
  CHECK (reference_type IS NULL OR reference_type IN ('order', 'review', 'referral', 'signup', 'redemption', 'admin', 'wheel'));

CREATE UNIQUE INDEX IF NOT EXISTS loyalty_wheel_spin_bonus_unique
  ON public.loyalty_transactions (reference_id)
  WHERE reference_type = 'wheel' AND type = 'bonus';

INSERT INTO public.reward_wheel_config (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- Seed once; subsequent migration reapplications never overwrite admin changes.
INSERT INTO public.reward_wheel_slices (
  position, label, reward_type, reward_value, min_order_amount, expiry_days, weight, color, is_active
)
SELECT * FROM (VALUES
  (0, '10 M Coins', 'coins', 10::numeric, 0::numeric, 30, 22::numeric, '#FC2779', true),
  (1, 'Better Luck Next Time', 'none', 0::numeric, 0::numeric, 30, 24::numeric, '#3B2432', true),
  (2, '₹50 Off', 'promo_fixed', 50::numeric, 999::numeric, 30, 12::numeric, '#F4A7C3', true),
  (3, '20 M Coins', 'coins', 20::numeric, 0::numeric, 30, 16::numeric, '#6D3B56', true),
  (4, '5% Off', 'promo_percent', 5::numeric, 1499::numeric, 30, 8::numeric, '#E9C46A', true),
  (5, '50 M Coins', 'coins', 50::numeric, 0::numeric, 30, 5::numeric, '#C25585', true),
  (6, '₹100 Off', 'promo_fixed', 100::numeric, 1999::numeric, 30, 3::numeric, '#2D1423', true),
  (7, 'Spin Again Next Month', 'none', 0::numeric, 0::numeric, 30, 10::numeric, '#E9D8E1', true)
) AS seed(position, label, reward_type, reward_value, min_order_amount, expiry_days, weight, color, is_active)
WHERE NOT EXISTS (SELECT 1 FROM public.reward_wheel_slices);

ALTER TABLE public.reward_wheel_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_wheel_slices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_wheel_spins ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.reward_wheel_config, public.reward_wheel_slices, public.reward_wheel_spins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reward_wheel_config, public.reward_wheel_slices, public.reward_wheel_spins TO authenticated;
GRANT ALL ON public.reward_wheel_config, public.reward_wheel_slices, public.reward_wheel_spins TO service_role;

DROP POLICY IF EXISTS reward_wheel_config_select_active ON public.reward_wheel_config;
CREATE POLICY reward_wheel_config_select_active
  ON public.reward_wheel_config FOR SELECT TO authenticated
  USING (is_enabled = true);

DROP POLICY IF EXISTS reward_wheel_slices_select_active ON public.reward_wheel_slices;
CREATE POLICY reward_wheel_slices_select_active
  ON public.reward_wheel_slices FOR SELECT TO authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS reward_wheel_spins_select_own ON public.reward_wheel_spins;
CREATE POLICY reward_wheel_spins_select_own
  ON public.reward_wheel_spins FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Deterministic for a supplied draw, so boundary math can be tested without
-- moving prize selection into application code.
CREATE OR REPLACE FUNCTION public.pick_reward_wheel_slice(p_random double precision)
RETURNS public.reward_wheel_slices
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  result public.reward_wheel_slices%ROWTYPE;
  target numeric;
BEGIN
  SELECT COALESCE(sum(weight), 0) * least(greatest(COALESCE(p_random, 0), 0), 0.999999999999)
  INTO target
  FROM public.reward_wheel_slices
  WHERE is_active = true;

  SELECT s.* INTO result
  FROM public.reward_wheel_slices s
  WHERE s.is_active = true
    AND (
      SELECT COALESCE(sum(previous.weight), 0)
      FROM public.reward_wheel_slices previous
      WHERE previous.is_active = true AND previous.position <= s.position
    ) > target
  ORDER BY s.position
  LIMIT 1;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.pick_reward_wheel_slice(double precision) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pick_reward_wheel_slice(double precision) TO service_role;

-- One service-only write replaces the complete campaign atomically. Position
-- uniqueness is deferred so reordering existing rows cannot transiently clash.
CREATE OR REPLACE FUNCTION public.save_reward_wheel_config(
  p_actor uuid,
  p_config jsonb,
  p_slices jsonb
)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  item jsonb;
  item_id uuid;
  keep_ids uuid[] := '{}';
  index integer;
  active_count integer;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_actor AND deleted_at IS NULL AND (is_admin = true OR user_type = 'admin')
  ) THEN
    RAISE EXCEPTION 'Administrative access required';
  END IF;

  PERFORM 1 FROM public.reward_wheel_config WHERE id = 'default' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Glow Wheel configuration is missing'; END IF;

  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object'
     OR p_slices IS NULL OR jsonb_typeof(p_slices) <> 'array'
     OR jsonb_array_length(p_slices) NOT BETWEEN 2 AND 12 THEN
    RAISE EXCEPTION 'Glow Wheel requires 2 to 12 slices';
  END IF;

  IF COALESCE((p_config->>'monthly_free_spins')::integer, -1) NOT BETWEEN 0 AND 1
     OR COALESCE((p_config->>'order_spin_min_amount')::numeric, -1) < 0 THEN
    RAISE EXCEPTION 'Invalid Glow Wheel campaign settings';
  END IF;

  SELECT count(*) INTO active_count
  FROM jsonb_array_elements(p_slices)
  WHERE COALESCE((value->>'is_active')::boolean, false);
  IF active_count < 2 THEN RAISE EXCEPTION 'At least two slices must be active'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_slices) s
    WHERE length(trim(COALESCE(s.value->>'label', ''))) NOT BETWEEN 1 AND 40
      OR COALESCE(s.value->>'reward_type', '') NOT IN ('coins', 'promo_fixed', 'promo_percent', 'none')
      OR COALESCE((s.value->>'weight')::numeric, 0) <= 0
      OR COALESCE((s.value->>'min_order_amount')::numeric, -1) < 0
      OR COALESCE((s.value->>'expiry_days')::integer, 0) NOT BETWEEN 1 AND 365
      OR COALESCE(s.value->>'color', '') !~ '^#[0-9A-Fa-f]{6}$'
      OR (s.value->>'reward_type' = 'none' AND COALESCE((s.value->>'reward_value')::numeric, -1) <> 0)
      OR (s.value->>'reward_type' = 'coins' AND (
        COALESCE((s.value->>'reward_value')::numeric, 0) < 1
        OR (s.value->>'reward_value')::numeric <> trunc((s.value->>'reward_value')::numeric)
      ))
      OR (s.value->>'reward_type' = 'promo_fixed' AND COALESCE((s.value->>'reward_value')::numeric, 0) <= 0)
      OR (s.value->>'reward_type' = 'promo_percent' AND (
        COALESCE((s.value->>'reward_value')::numeric, 0) <= 0
        OR (s.value->>'reward_value')::numeric > 100
      ))
  ) THEN
    RAISE EXCEPTION 'Invalid Glow Wheel slice';
  END IF;

  SET CONSTRAINTS public.reward_wheel_slices_position_key DEFERRED;

  FOR index IN 0..jsonb_array_length(p_slices) - 1 LOOP
    item := p_slices->index;
    item_id := NULLIF(item->>'id', '')::uuid;
    IF item_id IS NOT NULL AND item_id = ANY(keep_ids) THEN
      RAISE EXCEPTION 'Duplicate Glow Wheel slice ID';
    END IF;
    IF item_id IS NOT NULL THEN keep_ids := array_append(keep_ids, item_id); END IF;
  END LOOP;

  DELETE FROM public.reward_wheel_slices
  WHERE cardinality(keep_ids) = 0 OR id <> ALL(keep_ids);

  FOR index IN 0..jsonb_array_length(p_slices) - 1 LOOP
    item := p_slices->index;
    item_id := COALESCE(NULLIF(item->>'id', '')::uuid, gen_random_uuid());
    INSERT INTO public.reward_wheel_slices (
      id, position, label, reward_type, reward_value, min_order_amount,
      expiry_days, weight, color, is_active
    ) VALUES (
      item_id,
      index,
      trim(item->>'label'),
      item->>'reward_type',
      (item->>'reward_value')::numeric,
      COALESCE((item->>'min_order_amount')::numeric, 0),
      COALESCE((item->>'expiry_days')::integer, 30),
      (item->>'weight')::numeric,
      upper(item->>'color'),
      COALESCE((item->>'is_active')::boolean, true)
    )
    ON CONFLICT (id) DO UPDATE SET
      position = EXCLUDED.position,
      label = EXCLUDED.label,
      reward_type = EXCLUDED.reward_type,
      reward_value = EXCLUDED.reward_value,
      min_order_amount = EXCLUDED.min_order_amount,
      expiry_days = EXCLUDED.expiry_days,
      weight = EXCLUDED.weight,
      color = EXCLUDED.color,
      is_active = EXCLUDED.is_active;
  END LOOP;

  UPDATE public.reward_wheel_config
  SET is_enabled = COALESCE((p_config->>'is_enabled')::boolean, false),
      monthly_free_spins = (p_config->>'monthly_free_spins')::integer,
      order_spin_min_amount = (p_config->>'order_spin_min_amount')::numeric,
      updated_at = now(),
      updated_by = p_actor
  WHERE id = 'default';
END;
$$;

REVOKE ALL ON FUNCTION public.save_reward_wheel_config(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_reward_wheel_config(uuid, jsonb, jsonb) TO service_role;

-- The only prize-issuing path. The profile row lock serializes all attempts for
-- one customer; partial unique indexes remain the final database guarantee.
CREATE OR REPLACE FUNCTION public.claim_reward_wheel_spin(
  p_user_id uuid,
  p_request uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  profile_id uuid;
  is_admin boolean;
  config public.reward_wheel_config%ROWTYPE;
  selected public.reward_wheel_slices%ROWTYPE;
  spin public.reward_wheel_spins%ROWTYPE;
  existing public.reward_wheel_spins%ROWTYPE;
  promo public.promo_codes%ROWTYPE;
  source text;
  period text;
  qualifying_order_id uuid;
  active_count integer;
  total_weight numeric;
  code text;
  attempt integer;
  expires_at timestamptz;
  balance integer;
  notification_title text;
  notification_body text;
BEGIN
  IF p_user_id IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'Invalid spin request'; END IF;

  SELECT p.id, (p.is_admin = true OR p.user_type = 'admin') INTO profile_id, is_admin
  FROM public.profiles p
  WHERE p.id = p_user_id AND p.deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer no longer exists or is deleted'; END IF;

  SELECT * INTO existing FROM public.reward_wheel_spins WHERE request_id = p_request;
  IF FOUND THEN
    IF existing.user_id <> p_user_id THEN RAISE EXCEPTION 'Spin request was already used'; END IF;
    spin := existing;
  ELSE
    SELECT * INTO config FROM public.reward_wheel_config WHERE id = 'default' FOR UPDATE;
    IF NOT FOUND OR NOT config.is_enabled THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'disabled');
    END IF;

    period := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM');
    IF config.monthly_free_spins > 0 AND NOT EXISTS (
      SELECT 1 FROM public.reward_wheel_spins
      WHERE user_id = p_user_id AND claim_source = 'monthly' AND claim_period = period
    ) THEN
      source := 'monthly';
    ELSE
      period := NULL;
      SELECT o.id INTO qualifying_order_id
      FROM public.orders o
      WHERE o.user_id = p_user_id
        AND o.status IN ('delivered', 'picked_up')
        AND o.total >= config.order_spin_min_amount
        AND NOT EXISTS (
          SELECT 1 FROM public.reward_wheel_spins prior
          WHERE prior.claim_source = 'order' AND prior.order_id = o.id
        )
      ORDER BY o.created_at, o.id
      LIMIT 1
      FOR UPDATE OF o;

      IF NOT FOUND THEN
        -- Admins get five monthly preview spins without needing a real order.
        IF is_admin AND (
          SELECT count(*) FROM public.reward_wheel_spins
          WHERE user_id = p_user_id AND claim_source = 'admin_test'
            AND claim_period = to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
        ) < 5 THEN
          period := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM');
          source := 'admin_test';
        ELSE
          RETURN jsonb_build_object('ok', false, 'reason', 'no_spins');
        END IF;
      ELSE
        source := 'order';
      END IF;
    END IF;

    SELECT count(*), COALESCE(sum(weight), 0)
    INTO active_count, total_weight
    FROM public.reward_wheel_slices
    WHERE is_active = true;
    IF active_count < 1 OR total_weight <= 0 THEN
      RAISE EXCEPTION 'Glow Wheel has no active slices';
    END IF;

    PERFORM s.id FROM public.reward_wheel_slices s WHERE s.is_active = true ORDER BY s.position FOR UPDATE;
    SELECT * INTO selected FROM public.pick_reward_wheel_slice(random());
    IF selected.id IS NULL THEN RAISE EXCEPTION 'Unable to select a Glow Wheel slice'; END IF;

    IF selected.reward_type IN ('promo_fixed', 'promo_percent') THEN
      expires_at := now() + make_interval(days => selected.expiry_days);
      FOR attempt IN 1..5 LOOP
        code := 'SPIN' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
        BEGIN
          INSERT INTO public.promo_codes (
            code, description, discount_type, discount_value, min_order_amount,
            max_discount_amount, usage_limit, used_count, once_per_user, is_active,
            starts_at, expires_at, apply_to, assigned_user_id, welcome_source
          ) VALUES (
            code,
            'Glow Wheel reward: ' || selected.label,
            CASE WHEN selected.reward_type = 'promo_fixed' THEN 'fixed' ELSE 'percentage' END,
            selected.reward_value,
            selected.min_order_amount,
            CASE WHEN selected.reward_type = 'promo_fixed' THEN selected.reward_value ELSE NULL END,
            1, 0, true, true, now(), expires_at, 'all', p_user_id, 'wheel'
          )
          RETURNING * INTO promo;
          EXIT;
        EXCEPTION WHEN unique_violation THEN
          IF attempt = 5 THEN RAISE; END IF;
        END;
      END LOOP;
    END IF;

    INSERT INTO public.reward_wheel_spins (
      request_id, user_id, claim_source, claim_period, order_id, slice_id,
      slice_label, reward_type, reward_value, coins_awarded, promo_code_id, promo_code
    ) VALUES (
      p_request, p_user_id, source, period,
      CASE WHEN source = 'order' THEN qualifying_order_id ELSE NULL END,
      selected.id, selected.label, selected.reward_type, selected.reward_value,
      CASE WHEN selected.reward_type = 'coins' THEN selected.reward_value::integer ELSE 0 END,
      promo.id, promo.code
    )
    RETURNING * INTO spin;

    IF selected.reward_type = 'coins' THEN
      INSERT INTO public.loyalty_points (user_id, balance, lifetime_earned, tier)
      VALUES (p_user_id, 0, 0, 'bronze')
      ON CONFLICT (user_id) DO NOTHING;
      PERFORM 1 FROM public.loyalty_points WHERE user_id = p_user_id FOR UPDATE;
      IF (SELECT lp.balance::bigint + spin.coins_awarded FROM public.loyalty_points lp WHERE lp.user_id = p_user_id) > 2147483647
         OR (SELECT lp.lifetime_earned::bigint + spin.coins_awarded FROM public.loyalty_points lp WHERE lp.user_id = p_user_id) > 2147483647 THEN
        RAISE EXCEPTION 'Reward exceeds the supported balance range';
      END IF;
      INSERT INTO public.loyalty_transactions (
        user_id, type, amount, reference_type, reference_id, status, note
      ) VALUES (
        p_user_id, 'bonus', spin.coins_awarded, 'wheel', spin.id, 'available',
        'Glow Wheel: ' || selected.label
      );
    END IF;

    IF selected.reward_type = 'coins' THEN
      notification_title := 'You won ' || spin.coins_awarded || ' M Coins!';
      notification_body := 'Your Glow Wheel reward is already available in your M Beauty Rewards wallet.';
    ELSIF selected.reward_type IN ('promo_fixed', 'promo_percent') THEN
      notification_title := 'Your Glow Wheel code is here';
      notification_body := 'Use ' || spin.promo_code || ' at checkout. '
        || CASE WHEN spin.reward_type = 'promo_fixed'
          THEN 'Save ₹' || trim(to_char(spin.reward_value, 'FM999999990.##'))
          ELSE 'Save ' || trim(to_char(spin.reward_value, 'FM999999990.##')) || '%' END
        || ' on orders of ₹' || trim(to_char(selected.min_order_amount, 'FM999999990.##'))
        || '+. Valid until ' || to_char(expires_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') || '.';
    ELSE
      notification_title := 'Glow Wheel result';
      notification_body := selected.label || '. Your next eligible spin will be waiting in M Beauty Rewards.';
    END IF;

    INSERT INTO public.user_notifications (user_id, title, body, type, link_url)
    VALUES (p_user_id, notification_title, notification_body, 'reward', '/rewards/wheel');
  END IF;

  IF spin.promo_code_id IS NOT NULL THEN
    SELECT * INTO promo FROM public.promo_codes WHERE id = spin.promo_code_id;
  END IF;
  SELECT COALESCE((SELECT lp.balance FROM public.loyalty_points lp WHERE lp.user_id = p_user_id), 0) INTO balance;

  RETURN jsonb_build_object(
    'ok', true,
    'spin', jsonb_build_object(
      'id', spin.id,
      'claim_source', spin.claim_source,
      'claim_period', spin.claim_period,
      'order_id', spin.order_id,
      'slice_id', spin.slice_id,
      'slice_label', spin.slice_label,
      'reward_type', spin.reward_type,
      'reward_value', spin.reward_value,
      'coins_awarded', spin.coins_awarded,
      'promo_code', spin.promo_code,
      'created_at', spin.created_at
    ),
    'balance', balance,
    'promo', CASE WHEN promo.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', promo.id,
      'code', promo.code,
      'discount_type', promo.discount_type,
      'discount_value', promo.discount_value,
      'min_order_amount', promo.min_order_amount,
      'expires_at', promo.expires_at
    ) END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_reward_wheel_spin(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reward_wheel_spin(uuid, uuid) TO service_role;
