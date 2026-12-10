-- SELBU MARKET: authoritative buyer/seller roles and account-mode preferences.
-- Staff and platform administrators remain governed by the separate IAM tables.
-- Existing Buyer and dual-role accounts retain checkout capability. Seller-only
-- accounts are excluded from Buyer backfill, including during the migration window.

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_account_roles (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('buyer','seller')),
  is_active boolean NOT NULL DEFAULT true,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  grant_source text NOT NULL CHECK (grant_source IN ('signup','self_activation','seller_approval','migration','seller_deactivation')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  deactivated_at timestamptz,
  PRIMARY KEY (user_id, role),
  CHECK ((is_active AND deactivated_at IS NULL) OR (NOT is_active AND deactivated_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS user_account_roles_active_role_idx
  ON public.user_account_roles(role, user_id) WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.user_account_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active_mode text CHECK (active_mode IN ('buyer','seller')),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.user_account_role_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('buyer','seller')),
  action text NOT NULL CHECK (action IN ('granted','reactivated','deactivated')),
  source text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS user_account_role_events_user_created_idx
  ON public.user_account_role_events(user_id, created_at DESC);

ALTER TABLE public.user_account_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_account_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_account_role_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own account roles" ON public.user_account_roles;
CREATE POLICY "Users can read their own account roles"
  ON public.user_account_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can read their own account preferences" ON public.user_account_preferences;
CREATE POLICY "Users can read their own account preferences"
  ON public.user_account_preferences FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can read their own account role events" ON public.user_account_role_events;
CREATE POLICY "Users can read their own account role events"
  ON public.user_account_role_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.user_account_roles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.user_account_preferences FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.user_account_role_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_account_roles TO authenticated;
GRANT SELECT ON public.user_account_preferences TO authenticated;
GRANT SELECT ON public.user_account_role_events TO authenticated;

-- Preserve existing behavior for users already registered before this migration.
INSERT INTO public.user_account_roles(user_id, role, is_active, grant_source)
SELECT u.id, 'buyer', true, 'migration'
FROM auth.users u
WHERE lower(coalesce(u.raw_user_meta_data->>'account_type','')) <> 'seller'
ON CONFLICT (user_id, role) DO NOTHING;

-- Existing approved sellers keep seller access. New seller access is granted only
-- by the seller-application approval trigger below.
INSERT INTO public.user_account_roles(user_id, role, is_active, grant_source)
SELECT sa.user_id, 'seller', true, 'migration'
FROM public.seller_applications sa
WHERE sa.status = 'approved'
ON CONFLICT (user_id, role) DO UPDATE
SET is_active = true, deactivated_at = NULL, updated_at = pg_catalog.now();

INSERT INTO public.user_account_preferences(user_id, active_mode)
SELECT u.id,
  CASE
    WHEN lower(coalesce(u.raw_user_meta_data->>'account_type','')) = 'seller'
      THEN CASE WHEN EXISTS (
        SELECT 1 FROM public.user_account_roles r
        WHERE r.user_id = u.id AND r.role = 'seller' AND r.is_active = true
      ) THEN 'seller' ELSE NULL END
    ELSE 'buyer'
  END
FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.selbu_assign_initial_buyer_role_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- Buyer access is self-service at registration. Seller access is never granted
  -- from user metadata; it is granted only after an approved seller application.
  IF NEW.raw_user_meta_data->>'account_type' IN ('buyer','both') THEN
    INSERT INTO public.user_account_roles(user_id,role,is_active,grant_source)
    VALUES(NEW.id,'buyer',true,'signup')
    ON CONFLICT (user_id,role) DO NOTHING;

    INSERT INTO public.user_account_preferences(user_id,active_mode)
    VALUES(NEW.id,'buyer')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_assign_initial_buyer_role ON auth.users;
CREATE TRIGGER selbu_assign_initial_buyer_role
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.selbu_assign_initial_buyer_role_v1();

CREATE OR REPLACE FUNCTION public.selbu_sync_approved_seller_role_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_was_active boolean;
BEGIN
  -- Approval is an administrative decision. Never let an applicant or an
  -- ordinary staff/browser session promote their own seller application.
  IF TG_OP = 'INSERT' AND NEW.status = 'approved'
     AND auth.uid() IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.platform_super_admins a WHERE a.user_id = auth.uid()
       UNION ALL
       SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
     ) THEN
    RAISE EXCEPTION 'Only an authorized platform administrator can approve a seller.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status
     AND auth.uid() IS NOT NULL
     AND COALESCE(pg_catalog.current_setting('selbu.seller_reactivation',true),'false') <> 'true'
     AND NOT EXISTS (
       SELECT 1 FROM public.platform_super_admins a WHERE a.user_id = auth.uid()
       UNION ALL
       SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
     ) THEN
    RAISE EXCEPTION 'Only an authorized platform administrator can change seller application status.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'approved' THEN
    SELECT r.is_active INTO v_was_active
    FROM public.user_account_roles r
    WHERE r.user_id = NEW.user_id AND r.role = 'seller';

    INSERT INTO public.user_account_roles(user_id,role,is_active,grant_source)
    VALUES(NEW.user_id,'seller',true,'seller_approval')
    ON CONFLICT (user_id,role) DO UPDATE
      SET is_active = true, deactivated_at = NULL,
          grant_source = 'seller_approval', updated_at = pg_catalog.now();

    INSERT INTO public.user_account_role_events(user_id,actor_user_id,role,action,source,details)
    VALUES(NEW.user_id,auth.uid(),'seller',
      CASE WHEN v_was_active = false THEN 'reactivated' ELSE 'granted' END,
      'seller_approval', pg_catalog.jsonb_build_object('application_id',NEW.id));
  ELSE
    UPDATE public.user_account_roles
    SET is_active = false, deactivated_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    WHERE user_id = NEW.user_id AND role = 'seller' AND is_active = true;

    IF FOUND THEN
      INSERT INTO public.user_account_role_events(user_id,actor_user_id,role,action,source,details)
      VALUES(NEW.user_id,auth.uid(),'seller','deactivated','seller_application_status',
        pg_catalog.jsonb_build_object('application_status',NEW.status,'application_id',NEW.id));
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_sync_approved_seller_role ON public.seller_applications;
CREATE TRIGGER selbu_sync_approved_seller_role
AFTER INSERT OR UPDATE OF status ON public.seller_applications
FOR EACH ROW EXECUTE FUNCTION public.selbu_sync_approved_seller_role_v1();

CREATE OR REPLACE FUNCTION public.account_my_access_v1()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT pg_catalog.jsonb_build_object(
    'roles', COALESCE((
      SELECT pg_catalog.jsonb_agg(r.role ORDER BY r.role)
      FROM public.user_account_roles r
      WHERE r.user_id = auth.uid() AND r.is_active = true
    ), '[]'::jsonb),
    'active_mode', (
      SELECT p.active_mode FROM public.user_account_preferences p
      WHERE p.user_id = auth.uid()
    ),
    'seller_status', (
      SELECT sa.status FROM public.seller_applications sa
      WHERE sa.user_id = auth.uid()
      LIMIT 1
    )
  )
  WHERE auth.uid() IS NOT NULL;
$function$;

CREATE OR REPLACE FUNCTION public.account_enable_buyer_v1()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_was_active boolean;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  SELECT is_active INTO v_was_active
  FROM public.user_account_roles
  WHERE user_id = v_user AND role = 'buyer'
  FOR UPDATE;

  INSERT INTO public.user_account_roles(user_id,role,is_active,grant_source,deactivated_at)
  VALUES(v_user,'buyer',true,'self_activation',NULL)
  ON CONFLICT (user_id,role) DO UPDATE
    SET is_active = true, deactivated_at = NULL,
        grant_source = 'self_activation', updated_at = pg_catalog.now()
    WHERE public.user_account_roles.is_active = false;

  INSERT INTO public.user_account_preferences(user_id,active_mode)
  VALUES(v_user,'buyer')
  ON CONFLICT (user_id) DO UPDATE
    SET active_mode = 'buyer', updated_at = pg_catalog.now();

  IF v_was_active IS DISTINCT FROM true THEN
    INSERT INTO public.user_account_role_events(user_id,actor_user_id,role,action,source)
    VALUES(v_user,v_user,'buyer',CASE WHEN v_was_active = false THEN 'reactivated' ELSE 'granted' END,'self_activation');
  END IF;

  RETURN public.account_my_access_v1();
END;
$function$;

CREATE OR REPLACE FUNCTION public.account_set_active_mode_v1(p_mode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_mode NOT IN ('buyer','seller') THEN
    RAISE EXCEPTION 'Invalid account mode' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = v_user AND r.role = p_mode AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'Requested account role is not active' USING ERRCODE = '42501';
  END IF;
  IF p_mode = 'seller' AND NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_user AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Seller approval is required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.user_account_preferences(user_id,active_mode)
  VALUES(v_user,p_mode)
  ON CONFLICT (user_id) DO UPDATE
    SET active_mode = EXCLUDED.active_mode, updated_at = pg_catalog.now();

  RETURN public.account_my_access_v1();
END;
$function$;

CREATE OR REPLACE FUNCTION public.account_deactivate_seller_v1()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = v_user AND r.role = 'seller' AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'Active seller role not found' USING ERRCODE = '42501';
  END IF;

  -- Serialize deactivation against service-booking requests, which lock the
  -- provider's auth.users row before creating a booking.
  PERFORM 1 FROM auth.users WHERE id = v_user FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.seller_id = v_user AND oi.status NOT IN ('delivered','cancelled','refunded')
  ) THEN
    RAISE EXCEPTION 'Kuna oda za muuzaji ambazo hazijakamilika. Kamilisha oda hizo kwanza.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.seller_payout_eligibility pe
    WHERE pe.seller_id = v_user
      AND pe.eligibility_status <> 'paid'
  ) THEN
    RAISE EXCEPTION 'Kuna payout, payout iliyoshindwa au dispute hold ambayo bado haijatatuliwa. Subiri ikamilike kwanza.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.seller_id = v_user AND oi.status = 'delivered'
      AND NOT EXISTS (
        SELECT 1 FROM public.seller_payout_eligibility pe
        WHERE pe.order_item_id = oi.id
      )
  ) THEN
    RAISE EXCEPTION 'Kuna mauzo yaliyowasilishwa ambayo bado hayajaingizwa kwenye payout review.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.order_cancellation_requests cr
    JOIN public.order_items oi ON oi.order_id = cr.order_id
    WHERE oi.seller_id = v_user
      AND (cr.order_item_id IS NULL OR cr.order_item_id = oi.id)
      AND cr.request_status IN ('auto_approved_refund_pending','under_review','return_refund_required','approved_refund_pending','refund_processing')
  ) THEN
    RAISE EXCEPTION 'Kuna maombi ya cancellation/refund ambayo hayajatatuliwa.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.order_item_refund_requests rr
    JOIN public.order_items oi ON oi.id = rr.order_item_id
    WHERE oi.seller_id = v_user
      AND (rr.request_status IN ('countdown_active','return_review_required','mobile_money_pending_provider')
        OR rr.recovery_required = true)
  ) THEN
    RAISE EXCEPTION 'Kuna maombi ya refund ambayo bado hayajatatuliwa.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.service_bookings b
    WHERE b.provider_id = v_user
      AND (b.status IN ('pending_provider_approval','awaiting_payment','paid','in_progress','disputed')
        OR b.payout_eligible_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Kuna booking au malipo ya huduma ambayo hayajakamilika.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.premium_subscriptions ps
    WHERE ps.seller_id = v_user AND ps.status = 'active'
      AND ps.expires_at > pg_catalog.now()
  ) THEN
    RAISE EXCEPTION 'Premium membership bado iko active. Sitisha au subiri muda wake uishe kwanza.' USING ERRCODE = 'P0001';
  END IF;

  -- The product moderation trigger allows only this narrowly-scoped archive operation.
  PERFORM pg_catalog.set_config('selbu.seller_archive','true',true);

  -- Hide listings without deleting historical product, order or financial records.
  UPDATE public.products
  SET is_active = false, archived_at = COALESCE(archived_at,pg_catalog.now()),
      archived_by = v_user
  WHERE seller_id = v_user;

  UPDATE public.product_price_offers
  SET is_active = false, updated_at = pg_catalog.now()
  WHERE seller_id = v_user AND is_active = true;

  UPDATE public.marketplace_services
  SET is_active = false, updated_at = pg_catalog.now()
  WHERE provider_id = v_user AND is_active = true;

  UPDATE public.user_account_roles
  SET is_active = false, deactivated_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE user_id = v_user AND role = 'seller';

  -- A seller-only account explicitly choosing to stop selling becomes buyer-only.
  INSERT INTO public.user_account_roles(user_id,role,is_active,grant_source)
  VALUES(v_user,'buyer',true,'seller_deactivation')
  ON CONFLICT (user_id,role) DO UPDATE
    SET is_active = true, deactivated_at = NULL,
        grant_source = 'seller_deactivation', updated_at = pg_catalog.now()
    WHERE public.user_account_roles.is_active = false;

  INSERT INTO public.user_account_preferences(user_id,active_mode)
  VALUES(v_user,'buyer')
  ON CONFLICT (user_id) DO UPDATE
    SET active_mode = 'buyer', updated_at = pg_catalog.now();

  INSERT INTO public.user_account_role_events(user_id,actor_user_id,role,action,source,details)
  VALUES(v_user,v_user,'seller','deactivated','self_service',
    pg_catalog.jsonb_build_object('reason','seller_account_deactivated'));

  RETURN public.account_my_access_v1();
END;
$function$;

-- Database-level enforcement: a seller-only account cannot create buyer orders
-- or service bookings until buyer functionality has been explicitly activated.
CREATE OR REPLACE FUNCTION public.selbu_require_buyer_role_for_order_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.buyer_id = auth.uid()
     AND NOT EXISTS (
       SELECT 1 FROM public.user_account_roles r
       WHERE r.user_id = auth.uid() AND r.role = 'buyer' AND r.is_active = true
     ) THEN
    RAISE EXCEPTION 'Activate buyer functionality before placing an order.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_require_buyer_role_for_order ON public.orders;
CREATE TRIGGER selbu_require_buyer_role_for_order
BEFORE INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.selbu_require_buyer_role_for_order_v1();

CREATE OR REPLACE FUNCTION public.selbu_require_buyer_role_for_service_booking_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.buyer_id = auth.uid()
     AND NOT EXISTS (
       SELECT 1 FROM public.user_account_roles r
       WHERE r.user_id = auth.uid() AND r.role = 'buyer' AND r.is_active = true
     ) THEN
    RAISE EXCEPTION 'Activate buyer functionality before booking a service.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = NEW.provider_id AND r.role = 'seller' AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'The service provider is not an active approved seller.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_require_buyer_role_for_service_booking ON public.service_bookings;
CREATE TRIGGER selbu_require_buyer_role_for_service_booking
BEFORE INSERT ON public.service_bookings
FOR EACH ROW EXECUTE FUNCTION public.selbu_require_buyer_role_for_service_booking_v1();

-- Seller-owned writes require an active seller role even when an old approved
-- seller_applications row remains for historical continuity.
-- Every new order line must belong to a seller whose role is still active.
-- This protects checkout even if a stale listing is accidentally reactivated.
CREATE OR REPLACE FUNCTION public.selbu_require_active_seller_for_order_item_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = NEW.seller_id AND r.role = 'seller' AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'The seller is no longer active on SELBU MARKET.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_require_active_seller_for_order_item ON public.order_items;
CREATE TRIGGER selbu_require_active_seller_for_order_item
BEFORE INSERT ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.selbu_require_active_seller_for_order_item_v1();

CREATE OR REPLACE FUNCTION public.selbu_require_active_seller_role_for_product_write_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid;
BEGIN
  v_owner := CASE WHEN TG_OP = 'DELETE' THEN OLD.seller_id ELSE NEW.seller_id END;
  IF auth.uid() IS NOT NULL AND v_owner = auth.uid()
     AND NOT EXISTS (
       SELECT 1 FROM public.user_account_roles r
       WHERE r.user_id = auth.uid() AND r.role = 'seller' AND r.is_active = true
     ) THEN
    RAISE EXCEPTION 'Active seller permission is required.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_require_active_seller_role_for_product_write ON public.products;
CREATE TRIGGER selbu_require_active_seller_role_for_product_write
BEFORE INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.selbu_require_active_seller_role_for_product_write_v1();

CREATE OR REPLACE FUNCTION public.selbu_require_active_seller_role_for_service_write_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid;
BEGIN
  v_owner := CASE WHEN TG_OP = 'DELETE' THEN OLD.provider_id ELSE NEW.provider_id END;
  IF auth.uid() IS NOT NULL AND v_owner = auth.uid()
     AND NOT EXISTS (
       SELECT 1 FROM public.user_account_roles r
       WHERE r.user_id = auth.uid() AND r.role = 'seller' AND r.is_active = true
     ) THEN
    RAISE EXCEPTION 'Active seller permission is required.' USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_require_active_seller_role_for_service_write ON public.marketplace_services;
CREATE TRIGGER selbu_require_active_seller_role_for_service_write
BEFORE INSERT OR UPDATE OR DELETE ON public.marketplace_services
FOR EACH ROW EXECUTE FUNCTION public.selbu_require_active_seller_role_for_service_write_v1();

REVOKE ALL ON FUNCTION public.account_my_access_v1() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.account_enable_buyer_v1() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.account_set_active_mode_v1(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.account_deactivate_seller_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_my_access_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.account_enable_buyer_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.account_set_active_mode_v1(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.account_deactivate_seller_v1() TO authenticated;

REVOKE ALL ON FUNCTION public.selbu_assign_initial_buyer_role_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_sync_approved_seller_role_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_require_buyer_role_for_order_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_require_buyer_role_for_service_booking_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_require_active_seller_for_order_item_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_require_active_seller_role_for_product_write_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_require_active_seller_role_for_service_write_v1() FROM PUBLIC, anon, authenticated;

COMMIT;
