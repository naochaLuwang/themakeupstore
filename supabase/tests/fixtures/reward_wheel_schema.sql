-- ISOLATED TEST DATABASE ONLY. Glow Wheel prerequisites; never apply to production.
-- Extends financial_schema + reward_users_schema with the current promo/notification shape.
GRANT ALL ON auth.users TO service_role; -- Fixture account setup only.
ALTER TABLE public.promo_codes ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.promo_codes
  ADD COLUMN description text,
  ADD COLUMN discount_type text NOT NULL DEFAULT 'fixed' CHECK (discount_type IN ('fixed', 'percentage')),
  ADD COLUMN discount_value numeric NOT NULL DEFAULT 0,
  ADD COLUMN min_order_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN max_discount_amount numeric,
  ADD COLUMN apply_to text NOT NULL DEFAULT 'all',
  ADD COLUMN assigned_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN welcome_source text;

-- The real prior constraint proves that Glow Wheel replaces it and permits wheel rewards.
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_welcome_source_check
  CHECK (welcome_source IS NULL OR welcome_source IN ('app_signup', 'referral'));

-- Mirrors 20261205163500_pickup_and_notifications_inbox.sql without its unrelated referral/checkout changes.
CREATE TABLE public.user_notifications (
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
CREATE INDEX idx_user_notifications_user_created ON public.user_notifications(user_id, created_at DESC);
CREATE INDEX idx_user_notifications_user_unread ON public.user_notifications(user_id) WHERE is_read = false;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_notifications TO authenticated;
GRANT UPDATE (is_read) ON public.user_notifications TO authenticated;
GRANT ALL ON public.user_notifications TO service_role;
CREATE POLICY user_notifications_select_own ON public.user_notifications
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY user_notifications_update_own_read ON public.user_notifications
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
