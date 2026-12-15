-- P3 Security & Privacy Compliance: Enable RLS on remaining PII/financial tables
-- Covers: job_applications, jobs, reward_coupons, and order_refunds.

BEGIN;

-- 1. Job applications contain applicant PII (full_name, email, phone, resume_url)
ALTER TABLE IF EXISTS public.job_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.job_applications FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.job_applications TO service_role;

-- 2. Job postings: public read only for active listings; writes via service_role/admin actions
ALTER TABLE IF EXISTS public.jobs ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.jobs TO anon, authenticated;
GRANT ALL ON public.jobs TO service_role;

DROP POLICY IF EXISTS jobs_select_active ON public.jobs;
CREATE POLICY jobs_select_active ON public.jobs
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

-- 3. Reward coupons: customers can read only their own coupons; writes via service_role only
ALTER TABLE IF EXISTS public.reward_coupons ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.reward_coupons FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reward_coupons TO authenticated;
GRANT ALL ON public.reward_coupons TO service_role;

DROP POLICY IF EXISTS reward_coupons_select_own ON public.reward_coupons;
CREATE POLICY reward_coupons_select_own ON public.reward_coupons
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 4. Order refunds audit table: customers can view refunds only on their own orders
ALTER TABLE IF EXISTS public.order_refunds ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.order_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.order_refunds TO authenticated;
GRANT ALL ON public.order_refunds TO service_role;

DROP POLICY IF EXISTS order_refunds_select_own ON public.order_refunds;
CREATE POLICY order_refunds_select_own ON public.order_refunds
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_id
        AND o.user_id = (SELECT auth.uid())
    )
  );

COMMIT;
