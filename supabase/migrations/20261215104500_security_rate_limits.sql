-- P1 Security Hardening: Distributed Fixed-Window Rate Limit Store & RPC
-- Backstop across serverless workers for financial, auth, AI, webhook, and public routes.

BEGIN;

CREATE TABLE IF NOT EXISTS public.security_rate_limits (
  key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  count integer NOT NULL DEFAULT 1 CHECK (count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS security_rate_limits_window_idx
  ON public.security_rate_limits (window_started_at);

ALTER TABLE public.security_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.security_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key text,
  p_window_seconds integer,
  p_max integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_window integer := greatest(1, least(coalesce(p_window_seconds, 60), 86400));
  v_max integer := greatest(1, least(coalesce(p_max, 60), 100000));
  v_key text := left(trim(coalesce(p_key, '')), 200);
  v_row public.security_rate_limits%ROWTYPE;
  v_allowed boolean := false;
  v_remaining integer := 0;
  v_retry integer := 0;
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'Rate limit key is required';
  END IF;

  INSERT INTO public.security_rate_limits (key, window_started_at, count, updated_at)
  VALUES (v_key, v_now, 1, v_now)
  ON CONFLICT (key) DO UPDATE
  SET window_started_at = CASE
        WHEN public.security_rate_limits.window_started_at <= v_now - make_interval(secs => v_window)
          THEN v_now
        ELSE public.security_rate_limits.window_started_at
      END,
      count = CASE
        WHEN public.security_rate_limits.window_started_at <= v_now - make_interval(secs => v_window)
          THEN 1
        ELSE least(v_max + 1, public.security_rate_limits.count + 1)
      END,
      updated_at = v_now
  RETURNING * INTO v_row;

  v_allowed := v_row.count <= v_max;
  v_remaining := greatest(0, v_max - least(v_row.count, v_max));
  v_retry := CASE
    WHEN v_allowed THEN 0
    ELSE greatest(1, ceil(extract(epoch FROM (v_row.window_started_at + make_interval(secs => v_window) - v_now)))::integer)
  END;

  -- Opportunistic bounded cleanup of stale windows (> 24h old)
  IF random() < 0.01 THEN
    DELETE FROM public.security_rate_limits
    WHERE key IN (
      SELECT key FROM public.security_rate_limits
      WHERE window_started_at < v_now - interval '1 day'
      LIMIT 200
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'remaining', v_remaining,
    'retry_after_seconds', v_retry
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO service_role;

COMMIT;
