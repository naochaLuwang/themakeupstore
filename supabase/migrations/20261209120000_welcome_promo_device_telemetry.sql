-- Extend welcome_vouchers with device platform/model/OS telemetry and add
-- an admin-only audit log for blocked duplicate-device welcome promo claims.

ALTER TABLE public.welcome_vouchers
  ADD COLUMN IF NOT EXISTS device_platform text,
  ADD COLUMN IF NOT EXISTS device_model text,
  ADD COLUMN IF NOT EXISTS device_os text;

ALTER TABLE public.welcome_vouchers DROP CONSTRAINT IF EXISTS welcome_vouchers_device_platform_check;
ALTER TABLE public.welcome_vouchers ADD CONSTRAINT welcome_vouchers_device_platform_check
  CHECK (device_platform IS NULL OR device_platform IN ('android', 'ios', 'web'));

CREATE INDEX IF NOT EXISTS idx_welcome_vouchers_created_at
  ON public.welcome_vouchers (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_welcome_vouchers_platform
  ON public.welcome_vouchers (device_platform, created_at DESC)
  WHERE device_platform IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.welcome_device_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  device_platform text CHECK (device_platform IS NULL OR device_platform IN ('android', 'ios', 'web')),
  device_model text,
  device_os text,
  source text NOT NULL CHECK (source IN ('app_signup', 'referral')),
  existing_voucher_id uuid REFERENCES public.welcome_vouchers(id) ON DELETE SET NULL,
  existing_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  outcome text NOT NULL DEFAULT 'blocked_duplicate_device'
    CHECK (outcome IN ('blocked_duplicate_device', 'blocked_existing_account')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_welcome_device_attempts_created_at
  ON public.welcome_device_attempts (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_welcome_device_attempts_device_id
  ON public.welcome_device_attempts (device_id, created_at DESC);

ALTER TABLE public.welcome_device_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.welcome_device_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.welcome_device_attempts TO authenticated;
GRANT ALL ON public.welcome_device_attempts TO service_role;

DROP POLICY IF EXISTS welcome_device_attempts_admin_select ON public.welcome_device_attempts;
CREATE POLICY welcome_device_attempts_admin_select
  ON public.welcome_device_attempts
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.deleted_at IS NULL
        AND (p.is_admin = true OR p.user_type = 'admin')
    )
  );
