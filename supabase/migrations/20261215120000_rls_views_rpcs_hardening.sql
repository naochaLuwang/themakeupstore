-- Security Hardening Migration: Enable & Enforce RLS, Fix Security Definer Views, Lock Down RPCs & search_path
-- Audited against live schema + application query paths in pdfkikpoalylyufuprki.

BEGIN;

-- =============================================================================
-- 1. 16 TABLES WITH RLS DISABLED & NO POLICIES -> ENABLE RLS + SCOPED POLICIES
-- =============================================================================

-- 1a. user_addresses (PII: name, phone, street, pincode)
ALTER TABLE IF EXISTS public.user_addresses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_addresses FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_addresses TO authenticated;
GRANT ALL ON public.user_addresses TO service_role;

DROP POLICY IF EXISTS user_addresses_owner_all ON public.user_addresses;
CREATE POLICY user_addresses_owner_all ON public.user_addresses
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_addresses_admin_read ON public.user_addresses;
CREATE POLICY user_addresses_admin_read ON public.user_addresses
  FOR SELECT TO authenticated
  USING ((SELECT app_security.current_profile_admin()));

-- 1b. beauty_profiles (personal profile data)
ALTER TABLE IF EXISTS public.beauty_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.beauty_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.beauty_profiles TO authenticated;
GRANT ALL ON public.beauty_profiles TO service_role;

DROP POLICY IF EXISTS beauty_profiles_owner_all ON public.beauty_profiles;
CREATE POLICY beauty_profiles_owner_all ON public.beauty_profiles
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS beauty_profiles_admin_read ON public.beauty_profiles;
CREATE POLICY beauty_profiles_admin_read ON public.beauty_profiles
  FOR SELECT TO authenticated
  USING ((SELECT app_security.current_profile_admin()));

-- 1c. contact_messages (PII: customer inquiries; admin UI reads/updates)
ALTER TABLE IF EXISTS public.contact_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.contact_messages TO authenticated;
GRANT ALL ON public.contact_messages TO service_role;

DROP POLICY IF EXISTS contact_messages_admin_read ON public.contact_messages;
CREATE POLICY contact_messages_admin_read ON public.contact_messages
  FOR SELECT TO authenticated
  USING ((SELECT app_security.current_profile_admin()));

-- 1d. promo_redemptions (customers check own usage; commits happen via service_role RPC)
ALTER TABLE IF EXISTS public.promo_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_redemptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.promo_redemptions TO authenticated;
GRANT ALL ON public.promo_redemptions TO service_role;

DROP POLICY IF EXISTS promo_redemptions_select_own ON public.promo_redemptions;
CREATE POLICY promo_redemptions_select_own ON public.promo_redemptions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT app_security.current_profile_admin()));

-- 1e. traffic_log (server/client log inserts; admin-only SELECT & Realtime)
ALTER TABLE IF EXISTS public.traffic_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.traffic_log FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.traffic_log TO anon, authenticated;
GRANT SELECT ON public.traffic_log TO authenticated;
GRANT ALL ON public.traffic_log TO service_role;

DROP POLICY IF EXISTS traffic_log_insert_self ON public.traffic_log;
CREATE POLICY traffic_log_insert_self ON public.traffic_log
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    session_id IS NOT NULL
    AND path IS NOT NULL
    AND (user_id IS NULL OR user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS traffic_log_admin_read ON public.traffic_log;
CREATE POLICY traffic_log_admin_read ON public.traffic_log
  FOR SELECT TO authenticated
  USING ((SELECT app_security.current_profile_admin()));

-- 1f. visitor_history (analytics PII; admin read only)
ALTER TABLE IF EXISTS public.visitor_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visitor_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.visitor_history TO authenticated;
GRANT ALL ON public.visitor_history TO service_role;

DROP POLICY IF EXISTS visitor_history_admin_read ON public.visitor_history;
CREATE POLICY visitor_history_admin_read ON public.visitor_history
  FOR SELECT TO authenticated
  USING ((SELECT app_security.current_profile_admin()));

-- 1g. product_reviews (public read for approved; owner & admin read all; mutations via service_role)
ALTER TABLE IF EXISTS public.product_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_reviews TO anon, authenticated;
GRANT ALL ON public.product_reviews TO service_role;

DROP POLICY IF EXISTS product_reviews_public_read ON public.product_reviews;
CREATE POLICY product_reviews_public_read ON public.product_reviews
  FOR SELECT TO anon, authenticated
  USING (is_approved = true);

DROP POLICY IF EXISTS product_reviews_owner_admin_read ON public.product_reviews;
CREATE POLICY product_reviews_owner_admin_read ON public.product_reviews
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT app_security.current_profile_admin()));

-- 1h. Public read-only catalog, shipping & site settings tables (admin mutations use service_role)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'concerns',
    'product_concerns',
    'product_variant_values',
    'shipping_methods',
    'shipping_zones',
    'site_settings',
    'variant_images',
    'variant_option_values',
    'variant_options'
  ]
  LOOP
    EXECUTE format('ALTER TABLE IF EXISTS public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_public_read', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)', t || '_public_read', t);
  END LOOP;
END $$;

-- =============================================================================
-- 2. 19 TABLES WITH INERT POLICIES & RLS OFF -> ENABLE RLS + HARDEN POLICIES
-- =============================================================================

-- 2a. carts & cart_items (authenticated owner + admin read)
ALTER TABLE IF EXISTS public.carts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.carts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carts TO authenticated;
GRANT ALL ON public.carts TO service_role;

DROP POLICY IF EXISTS "Admins can view all carts" ON public.carts;
DROP POLICY IF EXISTS "Users can manage own cart" ON public.carts;
CREATE POLICY "Users can manage own cart" ON public.carts
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Admins can view all carts" ON public.carts
  FOR SELECT TO authenticated
  USING ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.cart_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cart_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cart_items TO authenticated;
GRANT ALL ON public.cart_items TO service_role;

DROP POLICY IF EXISTS "Admins can view all cart items" ON public.cart_items;
DROP POLICY IF EXISTS "Users can manage own cart items" ON public.cart_items;
CREATE POLICY "Users can manage own cart items" ON public.cart_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.user_id = (SELECT auth.uid())));
CREATE POLICY "Admins can view all cart items" ON public.cart_items
  FOR SELECT TO authenticated
  USING ((SELECT app_security.current_profile_admin()));

-- 2b. wishlist (authenticated owner only)
ALTER TABLE IF EXISTS public.wishlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wishlist FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wishlist TO authenticated;
GRANT ALL ON public.wishlist TO service_role;

DROP POLICY IF EXISTS "Users can manage their own wishlist" ON public.wishlist;
CREATE POLICY "Users can manage their own wishlist" ON public.wishlist
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 2c. return_requests (owner read/insert + admin all)
ALTER TABLE IF EXISTS public.return_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.return_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.return_requests TO authenticated;
GRANT ALL ON public.return_requests TO service_role;

DROP POLICY IF EXISTS "Admins can manage return requests" ON public.return_requests;
DROP POLICY IF EXISTS "Users can insert return requests for own orders" ON public.return_requests;
DROP POLICY IF EXISTS "Users can view own return requests" ON public.return_requests;
CREATE POLICY "Admins can manage return requests" ON public.return_requests
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));
CREATE POLICY "Users can view own return requests" ON public.return_requests
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = return_requests.order_id AND o.user_id = (SELECT auth.uid()))
  );
CREATE POLICY "Users can insert return requests for own orders" ON public.return_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = return_requests.order_id AND o.user_id = (SELECT auth.uid()))
  );

-- 2d. wholesale_applications, wholesale_configs, category_wholesale_rules
ALTER TABLE IF EXISTS public.wholesale_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wholesale_applications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wholesale_applications TO authenticated;
GRANT ALL ON public.wholesale_applications TO service_role;

DROP POLICY IF EXISTS "Admins can manage wholesale applications" ON public.wholesale_applications;
DROP POLICY IF EXISTS "Users can submit their own application" ON public.wholesale_applications;
DROP POLICY IF EXISTS "Users can view their own application status" ON public.wholesale_applications;
CREATE POLICY "Admins can manage wholesale applications" ON public.wholesale_applications
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));
CREATE POLICY "Users can view their own application status" ON public.wholesale_applications
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can submit their own application" ON public.wholesale_applications
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'pending');

ALTER TABLE IF EXISTS public.wholesale_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wholesale_configs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wholesale_configs TO authenticated;
GRANT ALL ON public.wholesale_configs TO service_role;

DROP POLICY IF EXISTS "Admins can manage wholesale configs" ON public.wholesale_configs;
CREATE POLICY "Admins can manage wholesale configs" ON public.wholesale_configs
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.category_wholesale_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.category_wholesale_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.category_wholesale_rules TO authenticated;
GRANT ALL ON public.category_wholesale_rules TO service_role;

DROP POLICY IF EXISTS "Admins can manage wholesale rules" ON public.category_wholesale_rules;
DROP POLICY IF EXISTS "Authenticated users can view wholesale rules" ON public.category_wholesale_rules;
CREATE POLICY "Authenticated users can view wholesale rules" ON public.category_wholesale_rules
  FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Admins can manage wholesale rules" ON public.category_wholesale_rules
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

-- 2e. promo_codes + promo targets (CRITICAL: remove open authenticated UPDATE policy)
ALTER TABLE IF EXISTS public.promo_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.promo_codes TO anon, authenticated;
GRANT ALL ON public.promo_codes TO service_role;

DROP POLICY IF EXISTS "Users can bump used_count at checkout" ON public.promo_codes;
DROP POLICY IF EXISTS "Admins can manage promo codes" ON public.promo_codes;
DROP POLICY IF EXISTS "Allow public to view active promo codes" ON public.promo_codes;
CREATE POLICY "Allow public to view active promo codes" ON public.promo_codes
  FOR SELECT TO anon, authenticated
  USING (
    (is_active = true AND (assigned_user_id IS NULL OR assigned_user_id = (SELECT auth.uid())))
    OR (SELECT app_security.current_profile_admin())
  );
CREATE POLICY "Admins can manage promo codes" ON public.promo_codes
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.promo_code_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_code_products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.promo_code_products TO anon, authenticated;
GRANT ALL ON public.promo_code_products TO service_role;
DROP POLICY IF EXISTS "Admins can manage promo_code_products" ON public.promo_code_products;
DROP POLICY IF EXISTS "Allow public read promo_code_products" ON public.promo_code_products;
CREATE POLICY "Allow public read promo_code_products" ON public.promo_code_products
  FOR SELECT TO anon, authenticated USING (true);

ALTER TABLE IF EXISTS public.promo_code_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_code_categories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.promo_code_categories TO anon, authenticated;
GRANT ALL ON public.promo_code_categories TO service_role;
DROP POLICY IF EXISTS "Admins can manage promo_code_categories" ON public.promo_code_categories;
DROP POLICY IF EXISTS "Allow public read promo_code_categories" ON public.promo_code_categories;
CREATE POLICY "Allow public read promo_code_categories" ON public.promo_code_categories
  FOR SELECT TO anon, authenticated USING (true);

-- 2f. product_variants (CRITICAL: remove open authenticated UPDATE policy; keep admin ALL for POS)
ALTER TABLE IF EXISTS public.product_variants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_variants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_variants TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_variants TO authenticated;
GRANT ALL ON public.product_variants TO service_role;

DROP POLICY IF EXISTS "Users can decrement stock during checkout" ON public.product_variants;
DROP POLICY IF EXISTS "Allow public read variants" ON public.product_variants;
DROP POLICY IF EXISTS "Admins can manage product_variants" ON public.product_variants;
CREATE POLICY "Allow public read variants" ON public.product_variants
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins can manage product_variants" ON public.product_variants
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

-- 2g. Catalog & Editorial tables
ALTER TABLE IF EXISTS public.categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.categories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.categories TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT ALL ON public.categories TO service_role;
DROP POLICY IF EXISTS "Categories are viewable by everyone" ON public.categories;
DROP POLICY IF EXISTS "Admins can manage categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can update categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can delete categories" ON public.categories;
CREATE POLICY "Categories are viewable by everyone" ON public.categories
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins can manage categories" ON public.categories
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
DROP POLICY IF EXISTS "Allow public read products" ON public.products;
DROP POLICY IF EXISTS "Admins can manage products" ON public.products;
CREATE POLICY "Allow public read products" ON public.products
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins can manage products" ON public.products
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.product_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_categories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_categories TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_categories TO authenticated;
GRANT ALL ON public.product_categories TO service_role;
DROP POLICY IF EXISTS "Allow public read product_categories" ON public.product_categories;
DROP POLICY IF EXISTS "Admins can manage product_categories" ON public.product_categories;
CREATE POLICY "Allow public read product_categories" ON public.product_categories
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins can manage product_categories" ON public.product_categories
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.product_images ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_images FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_images TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_images TO authenticated;
GRANT ALL ON public.product_images TO service_role;
DROP POLICY IF EXISTS "Allow public read product_images" ON public.product_images;
DROP POLICY IF EXISTS "Admins can manage product_images" ON public.product_images;
CREATE POLICY "Allow public read product_images" ON public.product_images
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins can manage product_images" ON public.product_images
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.hero_banners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hero_banners FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hero_banners TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hero_banners TO authenticated;
GRANT ALL ON public.hero_banners TO service_role;
DROP POLICY IF EXISTS "Anyone can read active hero banners" ON public.hero_banners;
DROP POLICY IF EXISTS "Admins can manage hero banners" ON public.hero_banners;
CREATE POLICY "Anyone can read active hero banners" ON public.hero_banners
  FOR SELECT TO anon, authenticated USING (is_active = true);
CREATE POLICY "Admins can manage hero banners" ON public.hero_banners
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.journal_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.journal_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.journal_entries TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.journal_entries TO authenticated;
GRANT ALL ON public.journal_entries TO service_role;
DROP POLICY IF EXISTS "Anyone can read published journal entries" ON public.journal_entries;
DROP POLICY IF EXISTS "Admins can manage journal entries" ON public.journal_entries;
CREATE POLICY "Anyone can read published journal entries" ON public.journal_entries
  FOR SELECT TO anon, authenticated USING (is_published = true);
CREATE POLICY "Admins can manage journal entries" ON public.journal_entries
  FOR ALL TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));

-- 2h. back_in_stock_notifications & waitlist (validated public insert; admin-only read/manage)
ALTER TABLE IF EXISTS public.back_in_stock_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.back_in_stock_notifications FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.back_in_stock_notifications TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.back_in_stock_notifications TO authenticated;
GRANT ALL ON public.back_in_stock_notifications TO service_role;

DROP POLICY IF EXISTS "Allow public insert" ON public.back_in_stock_notifications;
DROP POLICY IF EXISTS "Admins can view notifications" ON public.back_in_stock_notifications;
DROP POLICY IF EXISTS "Admins can update notifications" ON public.back_in_stock_notifications;
DROP POLICY IF EXISTS "Admins can delete notifications" ON public.back_in_stock_notifications;
CREATE POLICY "Allow public insert" ON public.back_in_stock_notifications
  FOR INSERT TO anon, authenticated
  WITH CHECK (product_id IS NOT NULL AND email IS NOT NULL AND length(trim(email)) >= 5);
CREATE POLICY "Admins can view notifications" ON public.back_in_stock_notifications
  FOR SELECT TO authenticated USING ((SELECT app_security.current_profile_admin()));
CREATE POLICY "Admins can update notifications" ON public.back_in_stock_notifications
  FOR UPDATE TO authenticated
  USING ((SELECT app_security.current_profile_admin()))
  WITH CHECK ((SELECT app_security.current_profile_admin()));
CREATE POLICY "Admins can delete notifications" ON public.back_in_stock_notifications
  FOR DELETE TO authenticated USING ((SELECT app_security.current_profile_admin()));

ALTER TABLE IF EXISTS public.waitlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.waitlist FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.waitlist TO anon, authenticated;
GRANT SELECT ON public.waitlist TO authenticated;
GRANT ALL ON public.waitlist TO service_role;

DROP POLICY IF EXISTS "Public can join waitlist" ON public.waitlist;
DROP POLICY IF EXISTS "Admins can view waitlist" ON public.waitlist;
CREATE POLICY "Public can join waitlist" ON public.waitlist
  FOR INSERT TO anon, authenticated
  WITH CHECK (email IS NOT NULL AND length(trim(email)) >= 5);
CREATE POLICY "Admins can view waitlist" ON public.waitlist
  FOR SELECT TO authenticated USING ((SELECT app_security.current_profile_admin()));

-- =============================================================================
-- 3. FIX OVER-BROAD GRANTS/POLICIES ON TABLES ALREADY USING RLS
-- =============================================================================

-- 3a. push_tokens: drop broken USING (true) policy!
ALTER TABLE IF EXISTS public.push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_tokens TO authenticated;
GRANT ALL ON public.push_tokens TO service_role;
DROP POLICY IF EXISTS "Service role can manage all push tokens" ON public.push_tokens;
DROP POLICY IF EXISTS "Users can manage own push tokens" ON public.push_tokens;
CREATE POLICY "Users can manage own push tokens" ON public.push_tokens
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 3b. push_subscriptions: consolidate into clean authenticated policies & remove anon grants
ALTER TABLE IF EXISTS public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;
DROP POLICY IF EXISTS "Admins can view all subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can manage their own subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can view own subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "push_subscriptions_delete" ON public.push_subscriptions;
DROP POLICY IF EXISTS "push_subscriptions_insert" ON public.push_subscriptions;
DROP POLICY IF EXISTS "push_subscriptions_select" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_select" ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT app_security.current_profile_admin()));
CREATE POLICY "push_subscriptions_insert" ON public.push_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "push_subscriptions_update" ON public.push_subscriptions
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "push_subscriptions_delete" ON public.push_subscriptions
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT app_security.current_profile_admin()));

-- 3c. return_status_logs: drop WITH CHECK (true) insert & add admin SELECT/INSERT
ALTER TABLE IF EXISTS public.return_status_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.return_status_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.return_status_logs TO authenticated;
GRANT ALL ON public.return_status_logs TO service_role;
DROP POLICY IF EXISTS "Users can view own return logs" ON public.return_status_logs;
DROP POLICY IF EXISTS "authenticated can insert return status logs" ON public.return_status_logs;
CREATE POLICY "return_status_logs_select" ON public.return_status_logs
  FOR SELECT TO authenticated
  USING (
    (SELECT app_security.current_profile_admin())
    OR EXISTS (
      SELECT 1 FROM public.return_requests rr
      WHERE rr.id = return_status_logs.return_request_id
        AND rr.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY "return_status_logs_insert" ON public.return_status_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT app_security.current_profile_admin())
    OR EXISTS (
      SELECT 1 FROM public.return_requests rr
      WHERE rr.id = return_status_logs.return_request_id
        AND rr.user_id = (SELECT auth.uid())
    )
  );

-- 3d. legacy reward_points / reward_balance / reward_products
ALTER TABLE IF EXISTS public.reward_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reward_points FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reward_points TO authenticated;
GRANT ALL ON public.reward_points TO service_role;
DROP POLICY IF EXISTS "System can insert reward points" ON public.reward_points;
DROP POLICY IF EXISTS "Users can read own reward points" ON public.reward_points;
CREATE POLICY "Users can read own reward points" ON public.reward_points
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

ALTER TABLE IF EXISTS public.reward_balance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reward_balance FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reward_balance TO authenticated;
GRANT ALL ON public.reward_balance TO service_role;
DROP POLICY IF EXISTS "Users can read own balance" ON public.reward_balance;
CREATE POLICY "Users can read own balance" ON public.reward_balance
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

ALTER TABLE IF EXISTS public.reward_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reward_products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reward_products TO anon, authenticated;
GRANT ALL ON public.reward_products TO service_role;

-- 3e. delivery_partners, showcase_items, flash_sales, jobs, order_refunds, reward_coupons: clean extra table grants
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.delivery_partners FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.delivery_partners TO anon, authenticated;
GRANT ALL ON public.delivery_partners TO service_role;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.showcase_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.showcase_items TO anon, authenticated;
GRANT ALL ON public.showcase_items TO service_role;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.flash_sales FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.flash_sales TO anon, authenticated;
GRANT ALL ON public.flash_sales TO service_role;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.jobs TO anon, authenticated;
GRANT ALL ON public.jobs TO service_role;

REVOKE ALL ON public.order_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.order_refunds TO authenticated;
GRANT ALL ON public.order_refunds TO service_role;

REVOKE ALL ON public.reward_coupons FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reward_coupons TO authenticated;
GRANT ALL ON public.reward_coupons TO service_role;

-- =============================================================================
-- 4. SWITCH 5 SECURITY DEFINER VIEWS TO SECURITY INVOKER + REVOKE anon
-- =============================================================================
ALTER VIEW IF EXISTS public.promo_usage_details SET (security_invoker = true);
REVOKE ALL ON public.promo_usage_details FROM PUBLIC, anon;
GRANT SELECT ON public.promo_usage_details TO authenticated, service_role;

ALTER VIEW IF EXISTS public.user_address_with_shipping SET (security_invoker = true);
REVOKE ALL ON public.user_address_with_shipping FROM PUBLIC, anon;
GRANT SELECT ON public.user_address_with_shipping TO authenticated, service_role;

ALTER VIEW IF EXISTS public.product_stock_analytics SET (security_invoker = true);
REVOKE ALL ON public.product_stock_analytics FROM PUBLIC, anon;
GRANT SELECT ON public.product_stock_analytics TO authenticated, service_role;

ALTER VIEW IF EXISTS public.inventory_dashboard SET (security_invoker = true);
REVOKE ALL ON public.inventory_dashboard FROM PUBLIC, anon;
GRANT SELECT ON public.inventory_dashboard TO authenticated, service_role;

ALTER VIEW IF EXISTS public.traffic_heatmap SET (security_invoker = true);
REVOKE ALL ON public.traffic_heatmap FROM PUBLIC, anon;
GRANT SELECT ON public.traffic_heatmap TO authenticated, service_role;

-- =============================================================================
-- 5. LOCK DOWN RPCs & FIX MUTABLE search_path ON ALL PUBLIC FUNCTIONS
-- =============================================================================

-- 5a. Revoke legacy/trigger/service-only SECURITY DEFINER RPCs from PUBLIC, anon, authenticated
REVOKE ALL ON FUNCTION public.claim_fcm_token() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.claim_fcm_token() SET search_path = '';

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.handle_new_user() SET search_path = '';

REVOKE ALL ON FUNCTION public.handle_new_user_cart() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.handle_new_user_cart() SET search_path = '';

REVOKE ALL ON FUNCTION public.handle_wholesale_approval() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.handle_wholesale_approval() SET search_path = '';

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO service_role;
ALTER FUNCTION public.delete_my_account() SET search_path = '';

REVOKE ALL ON FUNCTION public.delete_user_account() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account() TO service_role;
ALTER FUNCTION public.delete_user_account() SET search_path = '';

REVOKE ALL ON FUNCTION public.delete_user_permanent() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_permanent() TO service_role;
ALTER FUNCTION public.delete_user_permanent() SET search_path = '';

REVOKE ALL ON FUNCTION public.record_promo_redemption_atomic(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_promo_redemption_atomic(uuid, uuid, uuid) TO service_role;
ALTER FUNCTION public.record_promo_redemption_atomic(uuid, uuid, uuid) SET search_path = '';

-- 5b. Harden trigger functions with fixed search_path & revoke direct client execution
CREATE OR REPLACE FUNCTION public.credit_reward_points()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_points integer;
begin
    if new.status = 'delivered' and old.status is distinct from 'delivered' then
        select points into v_points
        from public.reward_points
        where order_id = new.id
          and status = 'pending'
          and type = 'earned'
        limit 1;

        if v_points > 0 then
            update public.reward_points
            set status = 'available',
                updated_at = now()
            where order_id = new.id
              and status = 'pending'
              and type = 'earned';

            insert into public.reward_balance (user_id, balance, lifetime_earned, updated_at)
            values (new.user_id, v_points, v_points, now())
            on conflict (user_id) do update
            set balance = reward_balance.balance + v_points,
                lifetime_earned = reward_balance.lifetime_earned + v_points,
                updated_at = now();
        end if;
    end if;

    if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
        update public.reward_points
        set status = 'cancelled',
            updated_at = now()
        where order_id = new.id
          and status = 'pending'
          and type = 'earned';
    end if;

    return new;
end;
$function$;
REVOKE ALL ON FUNCTION public.credit_reward_points() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.handle_po_received() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.handle_po_received() SET search_path = '';

REVOKE ALL ON FUNCTION public.log_initial_return_status() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.log_initial_return_status() SET search_path = '';

REVOKE ALL ON FUNCTION public.log_return_status_change() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.log_return_status_change() SET search_path = '';

REVOKE ALL ON FUNCTION public.touch_cart_updated_at() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.touch_cart_updated_at() SET search_path = '';

REVOKE ALL ON FUNCTION public.update_gift_card_balance() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.update_gift_card_balance() SET search_path = '';

REVOKE ALL ON FUNCTION public.update_return_request_timestamp() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.update_return_request_timestamp() SET search_path = '';

REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.update_updated_at_column() SET search_path = '';

-- 5c. Qualify & lock down legacy coin/stock helpers
CREATE OR REPLACE FUNCTION public.atomic_redeem_coins(p_user_id uuid, p_amount integer, p_order_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  current_balance INTEGER;
BEGIN
  SELECT balance INTO current_balance FROM public.loyalty_points WHERE user_id = p_user_id FOR UPDATE;
  IF COALESCE(current_balance, 0) < p_amount THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.loyalty_transactions (user_id, type, amount, reference_type, reference_id, status, note)
  VALUES (p_user_id, 'spend', p_amount, 'order', p_order_id, 'available',
          p_amount || ' M Coins redeemed at checkout');

  RETURN TRUE;
END;
$function$;
REVOKE ALL ON FUNCTION public.atomic_redeem_coins(uuid, integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atomic_redeem_coins(uuid, integer, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.atomic_reverse_coins(p_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  tx_record RECORD;
BEGIN
  SELECT id, user_id, amount INTO tx_record
  FROM public.loyalty_transactions
  WHERE reference_id = p_order_id
    AND type = 'spend'
    AND reference_type = 'order'
    AND status = 'available'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  UPDATE public.loyalty_transactions
  SET status = 'cancelled', note = note || ' (reversed on cancel)'
  WHERE id = tx_record.id;

  RETURN tx_record.amount;
END;
$function$;
REVOKE ALL ON FUNCTION public.atomic_reverse_coins(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atomic_reverse_coins(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.increment_stock(row_id uuid, amount integer)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF amount IS NULL OR amount <= 0 THEN
    RAISE EXCEPTION 'Invalid stock increment amount';
  END IF;
  UPDATE public.product_variants
  SET stock = stock + amount
  WHERE id = row_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.increment_stock(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_stock(uuid, integer) TO service_role;

-- 5d. Guard decrement_stock (admin + service_role only; revoke anon!)
CREATE OR REPLACE FUNCTION public.decrement_stock(row_id uuid, amount integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  current_stock integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND NOT app_security.current_profile_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF amount IS NULL OR amount <= 0 THEN
    RAISE EXCEPTION 'Invalid stock decrement amount';
  END IF;

  SELECT stock INTO current_stock
  FROM public.product_variants
  WHERE id = row_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF current_stock < amount THEN
    RETURN false;
  END IF;

  UPDATE public.product_variants
  SET stock = stock - amount
  WHERE id = row_id;

  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.decrement_stock(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decrement_stock(uuid, integer) TO authenticated, service_role;

-- 5e. Guard get_or_create_cart (caller must own p_user_id or be service_role; revoke anon!)
CREATE OR REPLACE FUNCTION public.get_or_create_cart(p_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  existing_id uuid;
  new_id uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role'
     AND ((SELECT auth.uid()) IS NULL OR (SELECT auth.uid()) <> p_user_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT id INTO existing_id
  FROM public.carts
  WHERE user_id = p_user_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF existing_id IS NOT NULL THEN
    UPDATE public.carts
    SET updated_at = now()
    WHERE id = existing_id;
    RETURN existing_id;
  END IF;

  INSERT INTO public.carts (user_id)
  VALUES (p_user_id)
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_or_create_cart(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_cart(uuid) TO authenticated, service_role;

COMMIT;
