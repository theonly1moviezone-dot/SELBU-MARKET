


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."account_deactivate_seller_v1"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."account_deactivate_seller_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."account_enable_buyer_v1"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."account_enable_buyer_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."account_my_access_v1"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."account_my_access_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."account_request_seller_reactivation_v1"("p_business_name" "text", "p_phone" "text" DEFAULT NULL::"text", "p_business_description" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_user uuid := auth.uid();
  v_application_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = v_user AND r.role = 'seller' AND r.is_active = false
  ) THEN
    RAISE EXCEPTION 'A deactivated seller account is required for reapplication.' USING ERRCODE = '42501';
  END IF;
  IF p_business_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_business_name)) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'Business name must contain between 2 and 160 characters.' USING ERRCODE = '22023';
  END IF;
  IF p_phone IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_phone)) > 40 THEN
    RAISE EXCEPTION 'Phone number is too long.' USING ERRCODE = '22023';
  END IF;
  IF p_business_description IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_business_description)) > 2000 THEN
    RAISE EXCEPTION 'Business description is too long.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('selbu.seller_reactivation','true',true);

  UPDATE public.seller_applications
  SET business_name = pg_catalog.btrim(p_business_name),
      phone = NULLIF(pg_catalog.btrim(COALESCE(p_phone,'')), ''),
      business_description = NULLIF(pg_catalog.btrim(COALESCE(p_business_description,'')), ''),
      status = 'pending',
      updated_at = pg_catalog.now()
  WHERE user_id = v_user
    AND status IN ('approved','rejected')
  RETURNING id INTO v_application_id;

  IF v_application_id IS NULL THEN
    RAISE EXCEPTION 'Seller application was not found or is already pending.' USING ERRCODE = 'P0002';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'application_id', v_application_id,
    'status', 'pending',
    'message', 'Seller reactivation request submitted for review.'
  );
END;
$$;


ALTER FUNCTION "public"."account_request_seller_reactivation_v1"("p_business_name" "text", "p_phone" "text", "p_business_description" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."account_set_active_mode_v1"("p_mode" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."account_set_active_mode_v1"("p_mode" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_decide_order_cancellation_request"("p_request_id" "uuid", "p_decision" "text", "p_explanation" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_request record;
  v_new_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins WHERE user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Huna ruhusa ya administrator.';
  END IF;
  IF p_decision NOT IN ('approve_refund', 'reject') THEN
    RAISE EXCEPTION 'Uamuzi haujatambulika.';
  END IF;
  IF p_explanation IS NULL OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000 THEN
    RAISE EXCEPTION 'Eleza uamuzi kwa herufi 10 hadi 1,000.';
  END IF;

  SELECT id, order_id, buyer_id, request_status
  INTO v_request
  FROM public.order_cancellation_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Cancellation request haijapatikana.'; END IF;
  IF v_request.request_status NOT IN (
    'under_review', 'return_refund_required', 'auto_approved_refund_pending'
  ) THEN
    RAISE EXCEPTION 'Ombi hili haliwezi kuamuliwa katika hali yake ya sasa.';
  END IF;

  v_new_status := CASE
    WHEN p_decision = 'approve_refund' THEN 'approved_refund_pending'
    ELSE 'rejected_with_reason'
  END;

  UPDATE public.order_cancellation_requests
  SET request_status = v_new_status,
      admin_response = trim(p_explanation),
      decision_reason = trim(p_explanation),
      decided_by = auth.uid(),
      decided_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    p_request_id, auth.uid(), v_request.request_status, v_new_status,
    'Admin decision: ' || trim(p_explanation)
  );

  INSERT INTO public.notifications (user_id, order_id, title, message, type)
  VALUES (
    v_request.buyer_id, v_request.order_id,
    'Cancellation request imepata uamuzi',
    'Ombi lako sasa lina hali: ' || v_new_status || '. ' || trim(p_explanation),
    'order_update'
  );

  RETURN jsonb_build_object('success', true, 'request_status', v_new_status);
END;
$$;


ALTER FUNCTION "public"."admin_decide_order_cancellation_request"("p_request_id" "uuid", "p_decision" "text", "p_explanation" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_reinstate_premium_seller"("p_seller_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_subscription public.premium_subscriptions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Marketplace administrator permission required.';
  END IF;

  SELECT * INTO v_subscription
  FROM public.premium_subscriptions
  WHERE seller_id = p_seller_id
  FOR UPDATE;
  IF NOT FOUND OR v_subscription.status <> 'suspended' THEN
    RAISE EXCEPTION 'No suspended Premium subscription was found.';
  END IF;
  IF v_subscription.expires_at IS NULL OR v_subscription.expires_at <= now() THEN
    UPDATE public.premium_subscriptions
    SET status = 'expired', updated_at = now()
    WHERE id = v_subscription.id;

    INSERT INTO public.premium_subscription_events (
      subscription_id, seller_id, event_type, old_status, new_status, actor_id, note
    )
    VALUES (
      v_subscription.id, p_seller_id, 'expired', 'suspended', 'expired',
      auth.uid(), 'Membership period expired while suspended; a new verified payment is required.'
    );

    RETURN jsonb_build_object('success', false, 'status', 'expired', 'reason', 'A new verified payment is required.');
  END IF;

  UPDATE public.premium_subscriptions
  SET status = 'active', updated_at = now()
  WHERE id = v_subscription.id;

  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status, actor_id, note
  )
  VALUES (
    v_subscription.id, p_seller_id, 'reinstated', 'suspended', 'active',
    auth.uid(), 'Administrator reinstated an unexpired membership.'
  );

  RETURN jsonb_build_object('success', true, 'status', 'active');
END;
$$;


ALTER FUNCTION "public"."admin_reinstate_premium_seller"("p_seller_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_review_product_v1"("p_product_id" bigint, "p_decision" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_product public.products%ROWTYPE;
  v_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = v_actor
  ) THEN
    RAISE EXCEPTION 'Marketplace administrator access required' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decision must be approve or reject' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND (v_reason IS NULL OR pg_catalog.char_length(v_reason) < 5 OR pg_catalog.char_length(v_reason) > 1000) THEN
    RAISE EXCEPTION 'A rejection reason between 5 and 1000 characters is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_product FROM public.products
  WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found' USING ERRCODE = 'P0002'; END IF;
  IF v_product.status <> 'pending' OR v_product.moderation_status <> 'pending' OR v_product.is_active THEN
    RAISE EXCEPTION 'Only inactive pending products can be reviewed' USING ERRCODE = '22023';
  END IF;
  IF v_product.seller_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_product.seller_id AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Product does not belong to an approved seller' USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    IF v_product.stock < 1 OR v_product.price <= 0
       OR NOT v_product.truthfulness_confirmed
       OR v_product.image_url IS NULL THEN
      RAISE EXCEPTION 'Product is missing valid stock, price, image or seller declaration' USING ERRCODE = '22023';
    END IF;
    UPDATE public.products SET
      status = 'active', is_active = true, moderation_status = 'approved',
      moderation_reason = NULL, moderation_checked_at = pg_catalog.now(),
      moderation_provider = 'manual_admin'
    WHERE id = p_product_id;
  ELSE
    UPDATE public.products SET
      status = 'pending', is_active = false, moderation_status = 'rejected',
      moderation_reason = v_reason, moderation_checked_at = pg_catalog.now(),
      moderation_provider = 'manual_admin'
    WHERE id = p_product_id;
  END IF;

  INSERT INTO public.product_moderation_audit_logs(product_id, actor_user_id, decision, reason)
  VALUES (p_product_id, v_actor, CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END, v_reason);

  RETURN pg_catalog.jsonb_build_object(
    'success', true, 'product_id', p_product_id,
    'status', CASE WHEN p_decision = 'approve' THEN 'active' ELSE 'pending' END
  );
END;
$$;


ALTER FUNCTION "public"."admin_review_product_v1"("p_product_id" bigint, "p_decision" "text", "p_reason" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."admin_review_product_v1"("p_product_id" bigint, "p_decision" "text", "p_reason" "text") IS 'Marketplace-admin-only product moderation. Approval/rejection is recorded in an append-only audit table.';



CREATE OR REPLACE FUNCTION "public"."admin_review_service_v1"("p_service_id" "uuid", "p_decision" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('approve','reject') THEN
    RAISE EXCEPTION 'Invalid moderation decision' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND (p_reason IS NULL OR length(btrim(p_reason)) < 5 OR length(btrim(p_reason)) > 1000) THEN
    RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.marketplace_services
  SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
      is_active = (p_decision = 'approve'),
      moderation_reason = CASE WHEN p_decision = 'reject' THEN btrim(p_reason) ELSE NULL END,
      updated_at = pg_catalog.now()
  WHERE id = p_service_id AND status = 'pending' AND is_active = false;
  RETURN FOUND;
END;
$$;


ALTER FUNCTION "public"."admin_review_service_v1"("p_service_id" "uuid", "p_decision" "text", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_suspend_premium_seller"("p_seller_id" "uuid", "p_reason" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_subscription public.premium_subscriptions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Marketplace administrator permission required.';
  END IF;
  IF p_reason IS NULL OR char_length(trim(p_reason)) < 10 OR char_length(trim(p_reason)) > 1000 THEN
    RAISE EXCEPTION 'A suspension reason of 10 to 1,000 characters is required.';
  END IF;

  SELECT * INTO v_subscription
  FROM public.premium_subscriptions
  WHERE seller_id = p_seller_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Premium subscription not found.'; END IF;
  IF v_subscription.status = 'suspended' THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'status', 'suspended');
  END IF;

  UPDATE public.premium_subscriptions
  SET status = 'suspended', updated_at = now()
  WHERE id = v_subscription.id;

  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status, actor_id, note
  )
  VALUES (
    v_subscription.id, p_seller_id, 'suspended', v_subscription.status, 'suspended',
    auth.uid(), trim(p_reason)
  );

  RETURN jsonb_build_object('success', true, 'status', 'suspended');
END;
$$;


ALTER FUNCTION "public"."admin_suspend_premium_seller"("p_seller_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."buyer_appeal_cancellation_decision"("p_request_id" "uuid", "p_explanation" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_request record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Tafadhali ingia kwanza.'; END IF;
  IF p_explanation IS NULL OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000 THEN
    RAISE EXCEPTION 'Maelezo ya appeal yawe na herufi 10 hadi 1,000.';
  END IF;

  SELECT id, order_id, request_status
  INTO v_request
  FROM public.order_cancellation_requests
  WHERE id = p_request_id AND buyer_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Ombi halijapatikana.'; END IF;
  IF v_request.request_status <> 'rejected_with_reason' THEN
    RAISE EXCEPTION 'Appeal inaruhusiwa baada ya ombi kukataliwa tu.';
  END IF;

  UPDATE public.order_cancellation_requests
  SET request_status = 'under_review',
      appeal_explanation = trim(p_explanation),
      appealed_at = now(),
      decided_by = NULL,
      decided_at = NULL,
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    p_request_id, auth.uid(), 'rejected_with_reason', 'under_review',
    'Buyer appeal: ' || trim(p_explanation)
  );

  RETURN jsonb_build_object('success', true, 'request_status', 'under_review');
END;
$$;


ALTER FUNCTION "public"."buyer_appeal_cancellation_decision"("p_request_id" "uuid", "p_explanation" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."buyer_confirm_order_item_delivery"("p_order_item_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_item record;
  v_user_id uuid;
  v_total_items integer;
  v_resolved_items integer;
  v_delivered_items integer;
  v_parent_status text;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  -- Lock both item and parent order to serialize duplicate confirmations
  -- and concurrent confirmations for different sellers in one order.
  SELECT
    oi.id,
    oi.order_id,
    oi.seller_id,
    oi.product_name,
    oi.status,
    oi.gross_amount,
    oi.commission_amount,
    oi.seller_amount,
    o.status AS order_status,
    o.buyer_id
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
    AND o.buyer_id = v_user_id
  FOR UPDATE OF oi, o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oda hii haijapatikana au huna ruhusa ya kuithibitisha.';
  END IF;

  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped') THEN
    RAISE EXCEPTION 'Oda lazima iwe imelipiwa kabla ya kuthibitisha kupokea bidhaa.';
  END IF;

  IF v_item.status <> 'shipped' THEN
    RAISE EXCEPTION 'Bidhaa lazima iwe imesafirishwa kabla ya kuthibitisha kupokelewa.';
  END IF;

  UPDATE public.order_items
  SET status = 'delivered',
      delivered_at = now()
  WHERE id = p_order_item_id
    AND status = 'shipped';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Uthibitisho wa kupokea bidhaa tayari umefanyika au bidhaa haipo kwenye hatua sahihi.';
  END IF;

  INSERT INTO public.order_status_history (
    order_item_id, old_status, new_status, changed_by, note
  )
  VALUES (
    p_order_item_id,
    'shipped',
    'delivered',
    v_user_id,
    'Mnunuzi amethibitisha kupokea bidhaa. Mfumo umerekodi uthibitisho huu.'
  );

  -- Create a non-transfer payout eligibility record. It deliberately remains
  -- under financial review because provider settlement, disputes and refund
  -- controls are not yet integrated. This is NOT a payout or money transfer.
  INSERT INTO public.seller_payout_eligibility (
    order_id,
    order_item_id,
    seller_id,
    gross_amount,
    commission_amount,
    net_amount,
    eligibility_status
  )
  VALUES (
    v_item.order_id,
    v_item.id,
    v_item.seller_id,
    COALESCE(v_item.gross_amount, v_item.seller_amount, 0),
    COALESCE(v_item.commission_amount, 0),
    COALESCE(v_item.seller_amount, 0),
    'awaiting_financial_review'
  )
  ON CONFLICT (order_item_id) DO NOTHING;

  -- Notify seller and buyer of the genuine receipt-confirmation event.
  INSERT INTO public.notifications (
    user_id, order_id, order_item_id, title, message, type
  )
  VALUES
  (
    v_item.seller_id,
    v_item.order_id,
    v_item.id,
    'Mnunuzi amethibitisha kupokea bidhaa',
    'Mnunuzi amethibitisha kupokea bidhaa: ' || v_item.product_name ||
      '. Mapato yanasubiri ukaguzi wa kifedha na usanidi wa payout.',
    'order_update'
  ),
  (
    v_user_id,
    v_item.order_id,
    v_item.id,
    'Uthibitisho wa kupokea umehifadhiwa',
    'Umefanikiwa kuthibitisha kupokea bidhaa: ' || v_item.product_name,
    'order_update'
  );

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (
      WHERE status IN ('delivered', 'cancelled', 'refunded')
    )::integer,
    COUNT(*) FILTER (WHERE status = 'delivered')::integer
  INTO v_total_items, v_resolved_items, v_delivered_items
  FROM public.order_items
  WHERE order_id = v_item.order_id;

  IF v_total_items > 0
     AND v_resolved_items = v_total_items
     AND v_delivered_items > 0 THEN
    UPDATE public.orders
    SET status = 'delivered',
        updated_at = now()
    WHERE id = v_item.order_id
      AND status IN ('paid', 'processing', 'shipped');
    v_parent_status := 'delivered';
  ELSE
    SELECT status INTO v_parent_status
    FROM public.orders
    WHERE id = v_item.order_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_item.order_id,
    'order_item_id', v_item.id,
    'item_status', 'delivered',
    'order_status', v_parent_status,
    'payout_eligibility', 'awaiting_financial_review',
    'payout_executed', false
  );
END;
$$;


ALTER FUNCTION "public"."buyer_confirm_order_item_delivery"("p_order_item_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."buyer_confirm_order_item_delivery_with_pin_v1"("p_order_item_id" "uuid", "p_pin" "text", "p_idempotency_key" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions', 'pg_temp'
    AS $_$
DECLARE
  v_user uuid := auth.uid();
  v_credential public.buyer_delivery_confirmation_credentials%ROWTYPE;
  v_existing public.buyer_delivery_confirmation_requests%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_order_item_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Ombi la uthibitisho halijakamilika.';
  END IF;

  SELECT * INTO v_existing
  FROM public.buyer_delivery_confirmation_requests
  WHERE buyer_id=v_user AND idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF v_existing.order_item_id <> p_order_item_id THEN
      RAISE EXCEPTION 'Ufunguo huu wa ombi umetumika kwa bidhaa nyingine.';
    END IF;
    RETURN v_existing.result || jsonb_build_object('duplicate',true);
  END IF;

  SELECT * INTO v_credential
  FROM public.buyer_delivery_confirmation_credentials
  WHERE user_id=v_user
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Weka PIN ya uthibitisho kwanza.'; END IF;
  IF v_credential.pin_expires_at <= now() THEN RAISE EXCEPTION 'PIN imeisha muda wake. Weka PIN mpya.'; END IF;
  IF v_credential.locked_until IS NOT NULL AND v_credential.locked_until > now() THEN
    RAISE EXCEPTION 'PIN imefungwa kwa muda kutokana na majaribio mengi.';
  END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$'
     OR v_credential.pin_hash <> extensions.crypt(p_pin, v_credential.pin_hash) THEN
    UPDATE public.buyer_delivery_confirmation_credentials
    SET failed_attempts=failed_attempts+1,
        locked_until=CASE WHEN failed_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END,
        updated_at=now()
    WHERE user_id=v_user;
    -- Return normally so PostgreSQL commits the failed-attempt counter.
    RETURN jsonb_build_object('success',false,'code','invalid_pin',
      'message','PIN si sahihi.');

  END IF;

  -- Existing lifecycle function retains ownership, paid/shipped state checks,
  -- locking, history, notification and payout-eligibility hold semantics.
  v_result := public.buyer_confirm_order_item_delivery(p_order_item_id);
  UPDATE public.buyer_delivery_confirmation_credentials
  SET failed_attempts=0, locked_until=NULL, updated_at=now()
  WHERE user_id=v_user;

  INSERT INTO public.buyer_delivery_confirmation_requests(buyer_id,order_item_id,idempotency_key,result)
  VALUES(v_user,p_order_item_id,p_idempotency_key,v_result);
  RETURN v_result || jsonb_build_object('duplicate',false,'server_verified',true);
END;
$_$;


ALTER FUNCTION "public"."buyer_confirm_order_item_delivery_with_pin_v1"("p_order_item_id" "uuid", "p_pin" "text", "p_idempotency_key" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."buyer_set_delivery_confirmation_pin_v1"("p_pin" "text", "p_current_pin" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'extensions', 'pg_temp'
    AS $_$
DECLARE v_user uuid := auth.uid(); v_credential public.buyer_delivery_confirmation_credentials%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object('success', false, 'code', 'invalid_new_pin');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  SELECT * INTO v_credential FROM public.buyer_delivery_confirmation_credentials WHERE user_id=v_user FOR UPDATE;
  IF FOUND THEN
    IF v_credential.locked_until IS NOT NULL AND v_credential.locked_until > now() THEN
      RETURN jsonb_build_object('success', false, 'code', 'temporarily_locked');
    END IF;
    IF p_current_pin IS NULL OR p_current_pin !~ '^[0-9]{6}$'
       OR v_credential.pin_hash <> extensions.crypt(p_current_pin, v_credential.pin_hash) THEN
      UPDATE public.buyer_delivery_confirmation_credentials
      SET failed_attempts=failed_attempts+1,
          locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE locked_until END,
          updated_at=now() WHERE user_id=v_user;
      RETURN jsonb_build_object('success', false, 'code', 'current_pin_invalid');
    END IF;
  END IF;
  INSERT INTO public.buyer_delivery_confirmation_credentials(user_id,pin_hash,pin_expires_at,failed_attempts,locked_until,updated_at)
  VALUES(v_user,extensions.crypt(p_pin,extensions.gen_salt('bf',12)),now()+interval '365 days',0,NULL,now())
  ON CONFLICT(user_id) DO UPDATE SET pin_hash=EXCLUDED.pin_hash,pin_expires_at=EXCLUDED.pin_expires_at,
    failed_attempts=0,locked_until=NULL,updated_at=now();
  RETURN jsonb_build_object('success',true,'expires_at',now()+interval '365 days');
END;
$_$;


ALTER FUNCTION "public"."buyer_set_delivery_confirmation_pin_v1"("p_pin" "text", "p_current_pin" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."capture_marketplace_order_item_status_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_event_type text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_event_type := CASE
    WHEN OLD.status = 'pending' AND NEW.status = 'processing' THEN 'seller_approved_item'
    WHEN OLD.status = 'processing' AND NEW.status = 'shipped' THEN 'shipment_recorded'
    WHEN OLD.status = 'shipped' AND NEW.status = 'delivered' THEN 'buyer_confirmed_receipt'
    WHEN NEW.status = 'refunded' THEN 'item_refunded'
    WHEN NEW.status = 'cancelled' THEN 'item_cancelled'
    ELSE 'order_item_status_changed'
  END;

  INSERT INTO public.marketplace_order_events (
    order_id, order_item_id, event_type, previous_status, new_status,
    actor_id, actor_source, metadata
  )
  VALUES (
    NEW.order_id, NEW.id, v_event_type, OLD.status, NEW.status,
    auth.uid(), CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END,
    jsonb_build_object(
      'product_name', NEW.product_name,
      'seller_id', NEW.seller_id,
      'tracking_number', NEW.tracking_number,
      'delivery_provider', NEW.delivery_provider,
      'seller_approved_at', NEW.seller_approved_at,
      'delivered_at', NEW.delivered_at
    )
  );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."capture_marketplace_order_item_status_event"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."capture_marketplace_order_status_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_event_type text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_event_type := CASE
    WHEN OLD.status = 'pending' AND NEW.status = 'paid' THEN 'payment_confirmed'
    WHEN OLD.status = 'pending' AND NEW.status = 'expired' THEN 'payment_expired'
    WHEN NEW.status = 'refunded' THEN 'order_refunded'
    ELSE 'order_status_changed'
  END;

  INSERT INTO public.marketplace_order_events (
    order_id, event_type, previous_status, new_status,
    actor_id, actor_source, metadata
  )
  VALUES (
    NEW.id, v_event_type, OLD.status, NEW.status,
    auth.uid(), CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END,
    jsonb_build_object(
      'order_number', NEW.order_number,
      'payment_expires_at', NEW.payment_expires_at
    )
  );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."capture_marketplace_order_status_event"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."capture_marketplace_payment_insert_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO public.marketplace_order_events (
    order_id, event_type, actor_id, actor_source,
    provider_reference, metadata, created_at
  )
  VALUES (
    NEW.order_id, 'verified_payment_recorded', NULL, 'system',
    NEW.provider_transaction_reference,
    jsonb_build_object(
      'payment_transaction_id', NEW.id,
      'buyer_id', NEW.buyer_id,
      'provider_name', NEW.provider_name,
      'payment_method', NEW.payment_method,
      'amount', NEW.amount,
      'currency', NEW.currency,
      'verified_at', NEW.verified_at
    ),
    COALESCE(NEW.created_at, now())  );
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."capture_marketplace_payment_insert_event"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."capture_marketplace_refund_insert_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO public.marketplace_order_events (
    order_id, order_item_id, event_type, actor_id, actor_source,
    provider_reference, metadata, created_at
  )
  VALUES (
    NEW.order_id, NEW.order_item_id, 'verified_refund_recorded', NULL, 'system',
    NEW.provider_refund_reference,
    jsonb_build_object(
      'refund_transaction_id', NEW.id,
      'payment_transaction_id', NEW.payment_transaction_id,
      'buyer_id', NEW.buyer_id,
      'provider_name', NEW.provider_name,
      'amount', NEW.amount,
      'currency', NEW.currency,
      'verified_at', NEW.verified_at
    ),
    COALESCE(NEW.created_at, now())
  );
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."capture_marketplace_refund_insert_event"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."capture_seller_payout_eligibility_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_event_type text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_event_type := 'seller_payout_eligibility_created';
  ELSIF OLD.eligibility_status IS DISTINCT FROM NEW.eligibility_status THEN
    v_event_type := 'seller_payout_status_changed';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.marketplace_order_events (
    order_id, order_item_id, event_type, previous_status, new_status,
    actor_id, actor_source, metadata
  )
  VALUES (
    NEW.order_id, NEW.order_item_id, v_event_type,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.eligibility_status END,
    NEW.eligibility_status,
    auth.uid(), CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END,
    jsonb_build_object(
      'seller_id', NEW.seller_id,
      'gross_amount', NEW.gross_amount,
      'commission_amount', NEW.commission_amount,
      'net_amount', NEW.net_amount,
      'hold_reason', NEW.hold_reason
    )
  );
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."capture_seller_payout_eligibility_event"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."confirm_service_booking_payment_v1"("p_booking_id" "uuid", "p_provider_reference" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_booking public.service_bookings%ROWTYPE;
  v_service public.marketplace_services%ROWTYPE;
BEGIN
  SELECT * INTO v_booking FROM public.service_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_booking.payment_status = 'paid' AND v_booking.payment_reference = btrim(coalesce(p_provider_reference, '')) THEN RETURN true; END IF;
  IF v_booking.status <> 'awaiting_payment' OR v_booking.payment_status <> 'pending' THEN RETURN false; END IF;
  IF p_provider_reference IS NULL OR length(btrim(p_provider_reference)) < 4 OR length(btrim(p_provider_reference)) > 200 THEN
    RAISE EXCEPTION 'Verified payment reference is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_service FROM public.marketplace_services WHERE id = v_booking.service_id;
  UPDATE public.service_bookings
  SET payment_status = 'paid', status = 'paid', payment_reference = btrim(p_provider_reference),
      paid_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = p_booking_id;
  INSERT INTO public.service_booking_messages(booking_id, sender_id, message, is_system)
  VALUES
    (p_booking_id, NULL, 'Booking imethibitishwa: ' || v_service.title || ' · Booking ID: ' || p_booking_id::text || ' · Bei: TSh ' || v_booking.service_price_snapshot::text || ' · Tarehe: ' || pg_catalog.to_char(v_booking.scheduled_at AT TIME ZONE 'Africa/Dar_es_Salaam', 'DD/MM/YYYY HH24:MI'), true),
    (p_booking_id, NULL, 'Malipo ya advance yamepokelewa na kuthibitishwa. Mawasiliano ya mnunuzi na mtoa huduma sasa yamefunguliwa. Baada ya huduma kupokelewa, mnunuzi abonyeze “Nimepokea huduma”.', true);
  RETURN true;
END;
$$;


ALTER FUNCTION "public"."confirm_service_booking_payment_v1"("p_booking_id" "uuid", "p_provider_reference" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_marketplace_order"("p_items" "jsonb", "p_delivery_phone" "text", "p_delivery_address" "text", "p_checkout_idempotency_key" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_buyer_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_total numeric := 0;
  v_item record;
  v_product record;
  v_offer record;
  v_rate numeric;
  v_tier_count integer;
  v_gross numeric;
  v_commission numeric;
  v_seller_amount numeric;
  v_original_price numeric;
  v_unit_price numeric;
  v_priced_items jsonb := '[]'::jsonb;
  v_normalized_items jsonb;
  v_request_hash text;
  v_existing public.orders%ROWTYPE;
  v_rows_updated integer;
BEGIN
  v_buyer_id := auth.uid();
  IF v_buyer_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  IF p_checkout_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Checkout key haipo. Tafadhali jaribu tena.';
  END IF;

  IF p_delivery_phone IS NULL OR length(trim(p_delivery_phone)) < 7 THEN
    RAISE EXCEPTION 'Weka namba sahihi ya simu.';
  END IF;
  IF p_delivery_address IS NULL OR length(trim(p_delivery_address)) < 5 THEN
    RAISE EXCEPTION 'Weka anwani kamili ya delivery.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Kikapu hakina bidhaa.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS e(item)
    WHERE jsonb_typeof(e.item) <> 'object'
       OR NOT (e.item ? 'product_id')
       OR NOT (e.item ? 'quantity')
       OR e.item->>'product_id' !~ '^[0-9]+$'
       OR e.item->>'quantity' !~ '^[0-9]+$'
       OR (e.item->>'product_id')::numeric <= 0
       OR (e.item->>'product_id')::numeric > 9223372036854775807
       OR (e.item->>'quantity')::numeric <= 0
       OR (e.item->>'quantity')::numeric > 10000
  ) THEN
    RAISE EXCEPTION 'Taarifa za bidhaa kwenye kikapu si sahihi.';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object('product_id', grouped.product_id, 'quantity', grouped.quantity)
    ORDER BY grouped.product_id
  )
  INTO v_normalized_items
  FROM (
    SELECT
      (e.item->>'product_id')::bigint AS product_id,
      SUM((e.item->>'quantity')::numeric)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS e(item)
    GROUP BY (e.item->>'product_id')::bigint
  ) AS grouped;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_normalized_items) AS e(item)
    WHERE (e.item->>'quantity')::integer > 10000
  ) THEN
    RAISE EXCEPTION 'Idadi ya bidhaa imezidi kiwango kinachoruhusiwa.';
  END IF;

  v_request_hash := md5(
    v_normalized_items::text || '|' ||
    trim(p_delivery_phone) || '|' ||
    trim(p_delivery_address)
  );

  -- Serialize retries for the same buyer/key, including concurrent requests.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(v_buyer_id::text || ':' || p_checkout_idempotency_key::text, 0)
  );

  SELECT *
  INTO v_existing
  FROM public.orders
  WHERE buyer_id = v_buyer_id
    AND checkout_idempotency_key = p_checkout_idempotency_key
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.checkout_request_hash IS DISTINCT FROM v_request_hash THEN
      RAISE EXCEPTION 'Checkout key hii tayari imetumika kwa kikapu au anwani tofauti. Anzisha checkout mpya.';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'total_amount', v_existing.total_amount,
      'status', v_existing.status,
      'idempotent_replay', true
    );
  END IF;

  LOCK TABLE public.marketplace_commission_tiers IN SHARE MODE;

  -- Validate and price every product once. Product row locks remain held
  -- until the transaction ends, so stock cannot be sold concurrently.
  FOR v_item IN
    SELECT
      (e.item->>'product_id')::bigint AS product_id,
      (e.item->>'quantity')::integer AS quantity
    FROM jsonb_array_elements(v_normalized_items) AS e(item)
    ORDER BY (e.item->>'product_id')::bigint
  LOOP
    SELECT id, name, price, stock, seller_id, is_active, status, moderation_status
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Bidhaa yenye ID % haipatikani.', v_item.product_id;
    END IF;

    IF v_product.is_active IS DISTINCT FROM TRUE
       OR v_product.status IS DISTINCT FROM 'active'
       OR v_product.moderation_status IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'Bidhaa % haijaidhinishwa kuuzwa.', COALESCE(v_product.name, 'isiyojulikana');
    END IF;

    IF v_product.price IS NULL OR v_product.price <= 0 THEN
      RAISE EXCEPTION 'Bei ya bidhaa % si sahihi.', v_product.name;
    END IF;

    IF v_product.seller_id IS NULL THEN
      RAISE EXCEPTION 'Bidhaa % haina taarifa za muuzaji.', v_product.name;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.seller_applications sa
      WHERE sa.user_id = v_product.seller_id
        AND sa.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Muuzaji wa bidhaa % hajaidhinishwa.', v_product.name;
    END IF;

    IF COALESCE(v_product.stock, 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Stock ya bidhaa % haitoshi.', v_product.name;
    END IF;

    v_original_price := v_product.price;
    v_unit_price := v_product.price;

    SELECT original_price, offer_price
    INTO v_offer
    FROM public.product_price_offers
    WHERE product_id = v_product.id
      AND seller_id = v_product.seller_id
      AND is_active = true
      AND starts_at <= now()
      AND (ends_at IS NULL OR ends_at > now())
    ORDER BY starts_at DESC
    LIMIT 1
    FOR SHARE;

    IF FOUND
       AND v_offer.original_price = v_product.price
       AND v_offer.offer_price > 0
       AND v_offer.offer_price < v_product.price THEN
      v_unit_price := v_offer.offer_price;
    END IF;

    SELECT COUNT(*)::integer, MAX(commission_rate)
    INTO v_tier_count, v_rate
    FROM public.marketplace_commission_tiers
    WHERE (min_price_exclusive IS NULL OR v_unit_price > min_price_exclusive)
      AND (max_price_inclusive IS NULL OR v_unit_price <= max_price_inclusive);

    IF v_tier_count <> 1 OR v_rate IS NULL OR v_rate < 0 OR v_rate > 100 THEN
      RAISE EXCEPTION 'Commission rate haijafafanuliwa vizuri kwa bidhaa %.', v_product.name;
    END IF;

    v_seller_amount := round(v_unit_price * v_item.quantity, 2);
    v_commission := round(v_unit_price * v_rate / 100 * v_item.quantity, 2);
    v_gross := v_seller_amount + v_commission;
    v_total := v_total + v_gross;

    v_priced_items := v_priced_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', COALESCE(v_product.name, 'Bidhaa'),
        'seller_id', v_product.seller_id,
        'quantity', v_item.quantity,
        'unit_price', v_unit_price,
        'original_unit_price', v_original_price,
        'discount_amount', round((v_original_price - v_unit_price) * v_item.quantity, 2),
        'gross_amount', v_gross,
        'commission_rate', v_rate,
        'commission_amount', v_commission,
        'seller_amount', v_seller_amount
      )
    );
  END LOOP;

  v_order_number := 'SM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.orders (
    order_number,
    buyer_id,
    status,
    total_amount,
    delivery_address,
    delivery_phone,
    checkout_idempotency_key,
    checkout_request_hash
  )
  VALUES (
    v_order_number,
    v_buyer_id,
    'pending',
    v_total,
    trim(p_delivery_address),
    trim(p_delivery_phone),
    p_checkout_idempotency_key,
    v_request_hash
  )
  RETURNING id INTO v_order_id;

  -- Use the exact same immutable price/commission snapshot used for total.
  FOR v_item IN
    SELECT *
    FROM jsonb_to_recordset(v_priced_items) AS x(
      product_id bigint,
      product_name text,
      seller_id uuid,
      quantity integer,
      unit_price numeric,
      original_unit_price numeric,
      discount_amount numeric,
      gross_amount numeric,
      commission_rate numeric,
      commission_amount numeric,
      seller_amount numeric
    )
    ORDER BY product_id
  LOOP
    INSERT INTO public.order_items (
      order_id,
      product_id,
      seller_id,
      product_name,
      quantity,
      unit_price,
      original_unit_price,
      discount_amount,
      gross_amount,
      commission_rate,
      commission_amount,
      seller_amount
    )
    VALUES (
      v_order_id,
      v_item.product_id,
      v_item.seller_id,
      v_item.product_name,
      v_item.quantity,
      v_item.unit_price,
      v_item.original_unit_price,
      v_item.discount_amount,
      v_item.gross_amount,
      v_item.commission_rate,
      v_item.commission_amount,
      v_item.seller_amount
    );

    UPDATE public.products
    SET stock = stock - v_item.quantity
    WHERE id = v_item.product_id
      AND stock >= v_item.quantity;

    GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
    IF v_rows_updated <> 1 THEN
      RAISE EXCEPTION 'Stock ya bidhaa % imebadilika. Tafadhali jaribu tena.', v_item.product_name;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_amount', v_total,
    'status', 'pending',
    'idempotent_replay', false
  );
END;
$_$;


ALTER FUNCTION "public"."create_marketplace_order"("p_items" "jsonb", "p_delivery_phone" "text", "p_delivery_address" "text", "p_checkout_idempotency_key" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_assert_staff_access"("p_action" "text", "p_limit" integer, "p_window_seconds" integer) RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_permissions jsonb;
  v_recent_count bigint;
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA_REQUIRED: staff must complete MFA before accessing Customer Care'
      using errcode = '42501';
  end if;

  select m.role,m.permissions into v_role,v_permissions
  from public.support_staff_memberships m
  where m.user_id = v_actor and m.is_active = true;
  if not found then
    raise exception 'Active Customer Care staff membership required' using errcode = '42501';
  end if;

  if p_action not in (
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
    'list_team','update_ticket_fields','lookup_order'
  ) or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid Customer Care access policy' using errcode = '22023';
  end if;

  if not coalesce(v_permissions->'actions' ? p_action,false) then
    raise exception 'Your staff permissions do not allow this action' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_actor::text),
    pg_catalog.hashtext(p_action)
  );

  select count(*) into v_recent_count
  from public.support_access_audit_logs l
  where l.actor_user_id = v_actor
    and l.action = p_action
    and l.created_at >= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds);

  if v_recent_count >= p_limit then
    raise exception 'RATE_LIMITED: too many Customer Care actions; wait and retry'
      using errcode = 'P4290';
  end if;

  return v_role;
end;
$$;


ALTER FUNCTION "public"."customer_care_assert_staff_access"("p_action" "text", "p_limit" integer, "p_window_seconds" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_customer_create_request_v1"("p_full_name" "text", "p_email" "text", "p_phone" "text", "p_category" "text", "p_order_number" "text", "p_order_item_id" "uuid", "p_subject" "text", "p_description" "text") RETURNS TABLE("id" "uuid", "reference_number" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_actor uuid := auth.uid();
  v_order_id uuid;
  v_reference text;
  v_id uuid;
  v_order_number text := nullif(pg_catalog.btrim(coalesce(p_order_number, '')), '');
  v_department text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_full_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_full_name)) NOT BETWEEN 2 AND 100
     OR p_email IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_email)) NOT BETWEEN 5 AND 254
     OR p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     OR p_phone IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_phone)) NOT BETWEEN 7 AND 30
     OR pg_catalog.btrim(p_phone) !~ '^[+0-9() .-]{7,30}$'
     OR p_subject IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_subject)) NOT BETWEEN 4 AND 140
     OR p_description IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 15 AND 5000 THEN
    RAISE EXCEPTION 'Taarifa za ombi hazijakamilika au si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IS NULL OR p_category NOT IN (
    'Order Issues', 'Payment Problems', 'Delivery Problems', 'Refund Requests',
    'Product Complaints', 'Account Problems', 'Technical Issues', 'Other Inquiries'
  ) THEN
    RAISE EXCEPTION 'Aina ya ombi si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IN (
    'Order Issues', 'Payment Problems', 'Delivery Problems',
    'Refund Requests', 'Product Complaints'
  ) AND v_order_number IS NULL THEN
    RAISE EXCEPTION 'Parent Order ID inahitajika kwa aina hii ya ombi.' USING ERRCODE = '22023';
  END IF;

  IF v_order_number IS NOT NULL THEN
    SELECT o.id, o.order_number
      INTO v_order_id, v_order_number
    FROM public.orders AS o
    WHERE o.buyer_id = v_actor
      AND pg_catalog.upper(o.order_number) = pg_catalog.upper(v_order_number)
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Oda haijapatikana kwenye akaunti yako.' USING ERRCODE = '42501';
    END IF;
  ELSIF p_order_item_id IS NOT NULL THEN
    RAISE EXCEPTION 'Chagua Parent Order ID kabla ya kuchagua bidhaa ya oda.' USING ERRCODE = '22023';
  END IF;

  IF p_order_item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.order_items AS oi
    WHERE oi.id = p_order_item_id
      AND oi.order_id = v_order_id
  ) THEN
    RAISE EXCEPTION 'Bidhaa hiyo haipo ndani ya Parent Order ID uliyochagua.' USING ERRCODE = '22023';
  END IF;

  v_department := CASE p_category
    WHEN 'Order Issues' THEN 'orders'
    WHEN 'Payment Problems' THEN 'payments'
    WHEN 'Delivery Problems' THEN 'delivery'
    WHEN 'Refund Requests' THEN 'refunds'
    WHEN 'Product Complaints' THEN 'seller_support'
    WHEN 'Account Problems' THEN 'account_security'
    WHEN 'Technical Issues' THEN 'technical'
    ELSE 'general'
  END;

  v_reference := 'SEL-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-'
    || pg_catalog.upper(
      pg_catalog.substr(
        pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
        1,
        8
      )
    );

  INSERT INTO public.customer_support_requests (
    reference_number, user_id, full_name, email, phone, category,
    order_number, order_item_id, channel, customer_initiated,
    intake_recorded_by, customer_verified_at, customer_verification_method,
    intake_note, subject, description, status, priority, department,
    escalation_level, resolved_at, closed_at, first_response_at,
    last_message_at, created_at, updated_at
  ) VALUES (
    v_reference, v_actor, pg_catalog.btrim(p_full_name), pg_catalog.btrim(p_email),
    pg_catalog.btrim(p_phone), p_category, v_order_number, p_order_item_id,
    'website', true, NULL, NULL, NULL, NULL,
    pg_catalog.btrim(p_subject), pg_catalog.btrim(p_description),
    'Open', 'normal', v_department, 0, NULL, NULL, NULL, NULL,
    pg_catalog.now(), pg_catalog.now()
  )
  RETURNING customer_support_requests.id INTO v_id;

  RETURN QUERY SELECT v_id, v_reference;
END;
$_$;


ALTER FUNCTION "public"."customer_care_customer_create_request_v1"("p_full_name" "text", "p_email" "text", "p_phone" "text", "p_category" "text", "p_order_number" "text", "p_order_item_id" "uuid", "p_subject" "text", "p_description" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_customer_get_conversation_v1"("p_request_id" "uuid") RETURNS TABLE("id" "uuid", "sender_kind" "text", "body" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.customer_support_requests r
    where r.id = p_request_id and r.user_id = v_actor
  ) then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;
  return query
  select m.id,m.sender_kind,m.body,m.created_at
  from public.support_ticket_messages m
  where m.request_id = p_request_id
  order by m.created_at asc;
end;
$$;


ALTER FUNCTION "public"."customer_care_customer_get_conversation_v1"("p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_customer_send_reply_v1"("p_request_id" "uuid", "p_body" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_body is null or pg_catalog.char_length(pg_catalog.btrim(p_body)) not between 1 and 10000 then
    raise exception 'Reply must contain 1 to 10000 characters' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.customer_support_requests r
    where r.id = p_request_id and r.user_id = v_actor and r.status <> 'Closed'
  ) then
    raise exception 'Support request not found or closed' using errcode = 'P0002';
  end if;
  insert into public.support_ticket_messages(request_id,sender_user_id,sender_kind,body)
  values(p_request_id,v_actor,'customer',pg_catalog.btrim(p_body)) returning id into v_id;
  update public.customer_support_requests
  set status = 'Open', resolved_at = null, last_message_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where id = p_request_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'customer_reply',p_request_id,jsonb_build_object('message_id',v_id));
  return v_id;
end;
$$;


ALTER FUNCTION "public"."customer_care_customer_send_reply_v1"("p_request_id" "uuid", "p_body" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_set_ticket_sla"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  ELSIF NEW.priority IS DISTINCT FROM OLD.priority OR NEW.sla_due_at IS NULL THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."customer_care_set_ticket_sla"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_add_internal_note_v1"("p_request_id" "uuid", "p_body" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
  v_id uuid;
begin
  v_role := public.customer_care_assert_staff_access('add_internal_note', 20, 60);
  if p_body is null or pg_catalog.char_length(pg_catalog.btrim(p_body)) not between 1 and 10000 then
    raise exception 'Note must contain 1 to 10000 characters' using errcode = '22023';
  end if;
  select a.assigned_to into v_assigned_to from public.support_ticket_assignments a where a.request_id = p_request_id;
  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before adding an internal note' using errcode = '42501';
  end if;
  insert into public.support_ticket_internal_notes(request_id,author_user_id,body)
  values(p_request_id,v_actor,pg_catalog.btrim(p_body)) returning id into v_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'add_internal_note',p_request_id,jsonb_build_object('note_id',v_id));
  return v_id;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_add_internal_note_v1"("p_request_id" "uuid", "p_body" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_assign_request_v1"("p_request_id" "uuid", "p_assignee" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  v_role := public.customer_care_assert_staff_access('assign_ticket', 20, 60);
  if v_role not in ('supervisor','support_admin') then
    raise exception 'Supervisor permission required to assign tickets' using errcode = '42501';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.support_staff_memberships m
    where m.user_id = p_assignee and m.is_active = true
  ) then
    raise exception 'Assignee must be an active Customer Care staff member' using errcode = '22023';
  end if;
  if p_assignee is null then
    delete from public.support_ticket_assignments where request_id = p_request_id;
  else
    insert into public.support_ticket_assignments(request_id,assigned_to,assigned_by)
    values(p_request_id,p_assignee,v_actor)
    on conflict(request_id) do update
      set assigned_to = excluded.assigned_to,
          assigned_by = excluded.assigned_by,
          assigned_at = pg_catalog.now();
  end if;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'assign_ticket',p_request_id,jsonb_build_object('assigned_to',p_assignee));
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_assign_request_v1"("p_request_id" "uuid", "p_assignee" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_claim_request_v3"("p_request_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_assigned_to uuid;
  v_inserted integer;
begin
  perform public.customer_care_assert_staff_access('claim_request', 10, 60);

  if p_request_id is null then
    raise exception 'Support request ID is required' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.customer_support_requests r where r.id = p_request_id
  ) then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  insert into public.support_ticket_assignments(request_id, assigned_to, assigned_by)
  values (p_request_id, v_actor, v_actor)
  on conflict (request_id) do nothing;

  get diagnostics v_inserted = row_count;

  select a.assigned_to
    into v_assigned_to
  from public.support_ticket_assignments a
  where a.request_id = p_request_id;

  if v_assigned_to is distinct from v_actor then
    raise exception 'This request is already assigned to another staff member'
      using errcode = '42501';
  end if;

  -- Log every successful claim call, including an idempotent repeat,
  -- so repeated requests remain covered by the per-action rate limit.
  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'claim_request', p_request_id,
    jsonb_build_object('assigned_to', v_actor, 'new_assignment', v_inserted > 0));
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_claim_request_v3"("p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_escalate_ticket_v1"("p_request_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_level integer;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('escalate_ticket', 10, 60);
  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'Senior staff permission required to escalate tickets' using errcode = '42501';
  end if;
  if p_reason is null or pg_catalog.char_length(pg_catalog.btrim(p_reason)) not between 5 and 1000 then
    raise exception 'Escalation reason must contain 5 to 1000 characters' using errcode = '22023';
  end if;
  select r.escalation_level, a.assigned_to
  into v_level, v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id
  for update of r;
  if not found then raise exception 'Support request not found' using errcode = 'P0002'; end if;
  if v_role not in ('supervisor','support_admin')
     and v_assigned_to is distinct from v_actor then
    raise exception 'Claim this request before escalating it' using errcode = '42501';
  end if;
  update public.customer_support_requests
  set escalation_level = least(escalation_level + 1,5),
      priority = case when priority in ('low','normal') then 'high' else priority end,
      updated_at = pg_catalog.now()
  where id = p_request_id
  returning escalation_level into v_level;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'escalate_ticket',p_request_id,jsonb_build_object('reason',pg_catalog.btrim(p_reason),'escalation_level',v_level));
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_escalate_ticket_v1"("p_request_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_get_analytics_v1"("p_from" timestamp with time zone DEFAULT NULL::timestamp with time zone, "p_to" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_from timestamptz := coalesce(p_from, pg_catalog.now() - interval '30 days');
  v_to timestamptz := coalesce(p_to, pg_catalog.now());
  v_result jsonb;
begin
  v_role := public.customer_care_assert_staff_access('view_analytics', 20, 60);
  if v_from >= v_to or v_to > pg_catalog.now() + interval '1 minute' then
    raise exception 'Invalid analytics date range.' using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'tickets_total', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to),
    'affected_orders', (select count(distinct r.order_number) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.order_number is not null),
    'open_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Open'),
    'in_progress_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'In Progress'),
    'waiting_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Awaiting Customer Response'),
    'resolved_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Resolved'),
    'closed_tickets', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status = 'Closed'),
    'channels', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('channel', x.channel, 'count', x.total) order by x.channel), '[]'::jsonb)
      from (select r.channel, count(*) as total from public.customer_support_requests r
        where r.created_at >= v_from and r.created_at < v_to group by r.channel) x
    ),
    'categories', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('category', x.category, 'count', x.total) order by x.total desc), '[]'::jsonb)
      from (select r.category, count(*) as total from public.customer_support_requests r
        where r.created_at >= v_from and r.created_at < v_to group by r.category) x
    ),
    'follow_up_required', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status in ('Open','In Progress','Awaiting Customer Response')),
    'resolved_or_closed', (select count(*) from public.customer_support_requests r where r.created_at >= v_from and r.created_at < v_to and r.status in ('Resolved','Closed'))
  ) into v_result;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values(v_actor, 'view_analytics', pg_catalog.jsonb_build_object('from',v_from,'to',v_to,'staff_role',v_role));

  return v_result;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_get_analytics_v1"("p_from" timestamp with time zone, "p_to" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_get_conversation_v1"("p_request_id" "uuid") RETURNS TABLE("id" "uuid", "entry_type" "text", "sender_user_id" "uuid", "body" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('view_request_detail', 30, 60);
  select a.assigned_to into v_assigned_to
  from public.support_ticket_assignments a where a.request_id = p_request_id;

  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before viewing its conversation' using errcode = '42501';
  end if;

  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'view_request_detail',p_request_id,jsonb_build_object('source','conversation_v1'));

  return query
  select m.id, 'message'::text, m.sender_user_id, m.body, m.created_at
  from public.support_ticket_messages m
  where m.request_id = p_request_id
  union all
  select n.id, 'internal_note'::text, n.author_user_id, n.body, n.created_at
  from public.support_ticket_internal_notes n
  where n.request_id = p_request_id
  order by created_at asc;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_get_conversation_v1"("p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_get_request_detail_v2"("p_request_id" "uuid") RETURNS TABLE("id" "uuid", "reference_number" "text", "subject" "text", "category" "text", "description" "text", "status" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_reference text;
  v_subject text;
  v_category text;
  v_description text;
  v_status text;
  v_created_at timestamptz;
begin
  if v_actor is null or not exists (
    select 1
    from public.support_staff_memberships m
    where m.user_id = v_actor and m.is_active = true
  ) then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  if p_request_id is null then
    raise exception 'Support request ID is required' using errcode = '22023';
  end if;

  select r.reference_number, r.subject, r.category, r.description, r.status, r.created_at
    into v_reference, v_subject, v_category, v_description, v_status, v_created_at
  from public.customer_support_requests r
  where r.id = p_request_id;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (
    v_actor,
    'view_request_detail',
    p_request_id,
    jsonb_build_object('reference_number', v_reference)
  );

  return query
  select p_request_id, v_reference, v_subject, v_category, v_description, v_status, v_created_at;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_get_request_detail_v2"("p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_get_request_detail_v3"("p_request_id" "uuid") RETURNS TABLE("id" "uuid", "reference_number" "text", "subject" "text", "category" "text", "description" "text", "status" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_reference text;
  v_subject text;
  v_category text;
  v_description text;
  v_status text;
  v_created_at timestamptz;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('view_request_detail', 30, 60);

  if p_request_id is null then    raise exception 'Support request ID is required' using errcode = '22023';
  end if;

  select r.reference_number, r.subject, r.category, r.description, r.status,
         r.created_at, a.assigned_to
    into v_reference, v_subject, v_category, v_description, v_status,
         v_created_at, v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  if v_assigned_to is distinct from v_actor and v_role <> 'supervisor' then
    raise exception 'Claim this request before viewing its details'
      using errcode = '42501';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'view_request_detail', p_request_id,
    jsonb_build_object('reference_number', v_reference));

  return query
  select p_request_id, v_reference, v_subject, v_category, v_description,
         v_status, v_created_at;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_get_request_detail_v3"("p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_get_request_detail_v4"("p_request_id" "uuid") RETURNS TABLE("id" "uuid", "reference_number" "text", "full_name" "text", "email_masked" "text", "phone_masked" "text", "category" "text", "order_number" "text", "subject" "text", "description" "text", "status" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "priority" "text", "department" "text", "escalation_level" integer, "sla_due_at" timestamp with time zone, "assigned_to" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('view_request_detail', 30, 60);

  select a.assigned_to into v_assigned_to
  from public.support_ticket_assignments a
  where a.request_id = p_request_id;

  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before viewing its details' using errcode = '42501';
  end if;

  return query
  select r.id, r.reference_number, r.full_name,
    case when r.email is null or pg_catalog.strpos(r.email,'@') = 0 then 'Hidden'
      else pg_catalog.left(r.email,1) || '***@' || pg_catalog.split_part(r.email,'@',2) end,
    case when pg_catalog.length(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g')) < 4 then 'Hidden'
      else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g'),4) end,
    r.category, r.order_number, r.subject, r.description, r.status, r.created_at,
    r.updated_at, r.priority, r.department, r.escalation_level, r.sla_due_at, v_assigned_to
  from public.customer_support_requests r
  where r.id = p_request_id;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'view_request_detail', p_request_id, jsonb_build_object('source','detail_v4'));
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_get_request_detail_v4"("p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_list_requests"() RETURNS TABLE("id" "uuid", "reference_number" "text", "full_name" "text", "email_masked" "text", "phone_masked" "text", "category" "text", "order_number" "text", "subject" "text", "description" "text", "status" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_actor uuid := auth.uid();
begin
 if v_actor is null or not exists (
  select 1 from public.support_staff_memberships m where m.user_id=v_actor and m.is_active=true
 ) then raise exception 'Customer Care staff access required' using errcode='42501'; end if;
 insert into public.support_access_audit_logs(actor_user_id,action,details)
 values(v_actor,'list_requests',jsonb_build_object('source','staff_dashboard'));
 return query
 select r.id,r.reference_number,r.full_name,
  case when r.email is null or position('@' in r.email)=0 then 'Hidden'
       else left(r.email,1)||'***@'||split_part(r.email,'@',2) end,
  case when length(regexp_replace(coalesce(r.phone,''),'\D','','g'))<4 then 'Hidden'
       else '***'||right(regexp_replace(r.phone,'\D','','g'),4) end,
  r.category,r.order_number,r.subject,r.description,r.status,r.created_at,r.updated_at
 from public.customer_support_requests r order by r.created_at desc limit 200;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_list_requests"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_list_requests_v2"() RETURNS TABLE("id" "uuid", "reference_number" "text", "full_name" "text", "email_masked" "text", "phone_masked" "text", "category" "text", "order_number" "text", "subject" "text", "status" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1
    from public.support_staff_memberships m
    where m.user_id = v_actor and m.is_active = true
  ) then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values (v_actor, 'list_requests', jsonb_build_object('source', 'staff_dashboard_v2'));

  return query
  select
    r.id,
    r.reference_number,
    r.full_name,
    case
      when r.email is null or position('@' in r.email) = 0 then 'Hidden'
      else left(r.email, 1) || '***@' || split_part(r.email, '@', 2)
    end,
    case
      when length(regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g')) < 4 then 'Hidden'
      else '***' || right(regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g'), 4)
    end,
    r.category,
    r.order_number,
    r.subject,
    r.status,
    r.created_at,
    r.updated_at
  from public.customer_support_requests r
  order by r.created_at desc
  limit 200;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_list_requests_v2"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_list_requests_v3"() RETURNS TABLE("id" "uuid", "reference_number" "text", "full_name" "text", "email_masked" "text", "phone_masked" "text", "category" "text", "order_number" "text", "subject" "text", "status" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "assigned_to_me" boolean, "unassigned" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  v_role := public.customer_care_assert_staff_access('list_requests', 20, 60);

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values (v_actor, 'list_requests',
    jsonb_build_object('source', 'staff_dashboard_v3'));

  return query
  select
    r.id,
    r.reference_number,
    case
      when a.request_id is null and v_role <> 'supervisor' then 'Mteja'
      else r.full_name
    end,
    case
      when a.request_id is null and v_role <> 'supervisor' then 'Hidden'
      when r.email is null or pg_catalog.strpos(r.email, '@') = 0 then 'Hidden'
      else pg_catalog.left(r.email, 1) || '***@' || pg_catalog.split_part(r.email, '@', 2)
    end,
    case
      when a.request_id is null and v_role <> 'supervisor' then 'Hidden'
      when pg_catalog.length(pg_catalog.regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g')) < 4 then 'Hidden'
      else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g'), 4)
    end,
    r.category,
    case
      when a.request_id is null and v_role <> 'supervisor' then null
      else r.order_number
    end,
    r.subject,
    r.status,
    r.created_at,
    r.updated_at,
    (a.assigned_to = v_actor),
    (a.request_id is null)
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where a.request_id is null
     or a.assigned_to = v_actor
     or v_role = 'supervisor'
  order by r.created_at desc
  limit 200;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_list_requests_v3"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_list_requests_v4"("p_search" "text" DEFAULT NULL::"text", "p_status" "text" DEFAULT NULL::"text", "p_priority" "text" DEFAULT NULL::"text", "p_department" "text" DEFAULT NULL::"text", "p_limit" integer DEFAULT 100) RETURNS TABLE("id" "uuid", "reference_number" "text", "full_name" "text", "email_masked" "text", "phone_masked" "text", "category" "text", "order_number" "text", "subject" "text", "status" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "priority" "text", "department" "text", "escalation_level" integer, "sla_due_at" timestamp with time zone, "last_message_at" timestamp with time zone, "assigned_to" "uuid", "assigned_to_me" boolean, "unassigned" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_search text := nullif(pg_catalog.btrim(coalesce(p_search,'')), '');
begin
  v_role := public.customer_care_assert_staff_access('list_requests', 20, 60);

  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;

  if p_status is not null and p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved','Closed') then
    raise exception 'Invalid status filter' using errcode = '22023';
  end if;
  if p_priority is not null and p_priority not in ('low','normal','high','urgent') then
    raise exception 'Invalid priority filter' using errcode = '22023';
  end if;
  if p_department is not null and p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Invalid department filter' using errcode = '22023';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values (v_actor, 'list_requests', jsonb_build_object('source','customer_care_command_center_v4'));

  return query
  select
    r.id,
    r.reference_number,
    case when a.request_id is null and v_role not in ('supervisor','support_admin') then 'Mteja' else r.full_name end,
    case
      when a.request_id is null and v_role not in ('supervisor','support_admin') then 'Hidden'
      when r.email is null or pg_catalog.strpos(r.email,'@') = 0 then 'Hidden'
      else pg_catalog.left(r.email,1) || '***@' || pg_catalog.split_part(r.email,'@',2)
    end,
    case
      when a.request_id is null and v_role not in ('supervisor','support_admin') then 'Hidden'
      when pg_catalog.length(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g')) < 4 then 'Hidden'
      else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g'),4)
    end,
    r.category,
    case when a.request_id is null and v_role not in ('supervisor','support_admin') then null else r.order_number end,
    r.subject,
    r.status,
    r.created_at,
    r.updated_at,
    r.priority,
    r.department,
    r.escalation_level,
    r.sla_due_at,
    r.last_message_at,
    a.assigned_to,
    (a.assigned_to = v_actor),
    (a.request_id is null)
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where
    (a.request_id is null or a.assigned_to = v_actor or v_role in ('supervisor','support_admin'))
    and (p_status is null or r.status = p_status)
    and (p_priority is null or r.priority = p_priority)
    and (p_department is null or r.department = p_department)
    and (
      v_search is null
      or r.reference_number ilike '%' || v_search || '%'
      or r.subject ilike '%' || v_search || '%'
      or r.order_number ilike '%' || v_search || '%'
    )
  order by
    case r.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,
    r.created_at desc
  limit p_limit;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_list_requests_v4"("p_search" "text", "p_status" "text", "p_priority" "text", "p_department" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_list_team_v1"() RETURNS TABLE("user_id" "uuid", "role" "text", "display_name" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_role text;
begin
  v_role := public.customer_care_assert_staff_access('list_team', 10, 60);
  if v_role not in ('supervisor','support_admin') then
    raise exception 'Supervisor permission required to view team roster' using errcode = '42501';
  end if;
  insert into public.support_access_audit_logs(actor_user_id,action,details)
  values(auth.uid(),'list_team',jsonb_build_object('source','customer_care_team_roster'));
  return query
  select m.user_id, m.role,
    coalesce(
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'),''),
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'),''),
      'Support staff'
    )::text
  from public.support_staff_memberships m
  join auth.users u on u.id = m.user_id
  where m.is_active = true
  order by m.role, 3;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_list_team_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_lookup_order_v1"("p_order_number" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  v_role := public.customer_care_assert_staff_access('lookup_order', 30, 60);

  if nullif(pg_catalog.btrim(coalesce(p_order_number,'')), '') is null
     or pg_catalog.length(pg_catalog.btrim(p_order_number)) > 120 then
    raise exception 'A valid Parent Order ID is required.' using errcode = '22023';
  end if;

  select o.* into v_order
  from public.orders o
  where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(p_order_number));

  if not found then
    raise exception 'ORDER_NOT_FOUND: No order matches this Parent Order ID.' using errcode = 'P0002';
  end if;

  if v_role not in ('supervisor','support_admin') and not exists (
    select 1
    from public.customer_support_requests r
    join public.support_ticket_assignments a on a.request_id = r.id
    where pg_catalog.upper(r.order_number) = pg_catalog.upper(v_order.order_number)
      and a.assigned_to = v_actor
  ) then
    raise exception 'ORDER_SCOPE_REQUIRED: Claim a ticket linked to this order before investigating it.'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'order', pg_catalog.jsonb_build_object(
      'id', v_order.id,
      'order_number', v_order.order_number,
      'status', v_order.status,
      'total_amount', v_order.total_amount,
      'created_at', v_order.created_at,
      'delivery_address', case when v_role in ('senior_agent','supervisor','support_admin') then v_order.delivery_address else null end,
      'delivery_phone_masked',
        case when pg_catalog.length(pg_catalog.regexp_replace(coalesce(v_order.delivery_phone,''),'[^0-9]','','g')) < 4
          then 'Hidden'
          else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(v_order.delivery_phone,''),'[^0-9]','','g'),4) end
    ),
    'buyer', coalesce((
      select pg_catalog.jsonb_build_object(
        'user_id', u.id,
        'full_name', coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name',''), 'Mteja'),
        'email_masked', case when u.email is null then 'Hidden' else pg_catalog.left(u.email,1) || '***@' || pg_catalog.split_part(u.email,'@',2) end,
        'phone_masked', case when pg_catalog.length(pg_catalog.regexp_replace(coalesce(u.phone,v_order.delivery_phone,''),'[^0-9]','','g')) < 4
          then 'Hidden'
          else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(u.phone,v_order.delivery_phone,''),'[^0-9]','','g'),4) end
      )
      from auth.users u where u.id = v_order.buyer_id
    ), pg_catalog.jsonb_build_object('user_id',null,'full_name','Mteja','email_masked','Hidden','phone_masked','Hidden')),
    'items', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'order_item_id', oi.id,
        'sub_order_number', so.sub_order_number,
        'seller_id', oi.seller_id,
        'seller_name', coalesce(sa.business_name, nullif(su.raw_user_meta_data->>'business_name',''), nullif(su.raw_user_meta_data->>'full_name',''), 'Seller'),
        'seller_phone_masked', case
          when pg_catalog.length(pg_catalog.regexp_replace(coalesce(sa.phone,su.phone,''),'[^0-9]','','g')) < 4 then 'Hidden'
          else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(sa.phone,su.phone,''),'[^0-9]','','g'),4) end,
        'product_id', oi.product_id,
        'product_name', oi.product_name,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'gross_amount', oi.gross_amount,
        'seller_amount', oi.seller_amount,
        'commission_amount', oi.commission_amount,
        'status', oi.status,
        'tracking_number', oi.tracking_number,
        'delivery_provider', oi.delivery_provider,
        'shipped_at', oi.shipped_at,
        'delivered_at', oi.delivered_at
      ) order by oi.created_at)
      from public.order_items oi
      left join public.marketplace_seller_sub_orders so
        on so.order_id = oi.order_id and so.seller_id = oi.seller_id
      left join public.seller_applications sa on sa.user_id = oi.seller_id
      left join auth.users su on su.id = oi.seller_id
      where oi.order_id = v_order.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'provider_name', pt.provider_name,
        'payment_method', pt.payment_method,
        'provider_transaction_reference', pt.provider_transaction_reference,
        'amount', pt.amount,
        'currency', pt.currency,
        'payment_status', pt.payment_status,
        'verified_at', pt.verified_at,
        'created_at', pt.created_at
      ) order by pt.created_at desc)
      from public.marketplace_payment_transactions pt where pt.order_id = v_order.id
    ), '[]'::jsonb),
    'refunds', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'order_item_id', rt.order_item_id,
        'provider_name', rt.provider_name,
        'provider_refund_reference', rt.provider_refund_reference,
        'amount', rt.amount,
        'currency', rt.currency,
        'refund_status', rt.refund_status,
        'verified_at', rt.verified_at
      ) order by rt.created_at desc)
      from public.marketplace_refund_transactions rt where rt.order_id = v_order.id
    ), '[]'::jsonb),
    'refund_requests', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'request_reference', rr.request_reference,
        'order_item_id', rr.order_item_id,
        'reason_code', rr.reason_code,
        'request_status', rr.request_status,
        'item_refund_amount', rr.item_refund_amount,
        'created_at', rr.created_at
      ) order by rr.created_at desc)
      from public.order_item_refund_requests rr where rr.order_id = v_order.id
    ), '[]'::jsonb),
    'cancellation_requests', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'request_reference', cr.request_reference,
        'order_item_id', cr.order_item_id,
        'reason_code', cr.reason_code,
        'request_status', cr.request_status,
        'created_at', cr.created_at
      ) order by cr.created_at desc)
      from public.order_cancellation_requests cr where cr.order_id = v_order.id
    ), '[]'::jsonb),
    'payouts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'order_item_id', pe.order_item_id,
        'seller_id', pe.seller_id,
        'gross_amount', pe.gross_amount,
        'commission_amount', pe.commission_amount,
        'net_amount', pe.net_amount,
        'eligibility_status', pe.eligibility_status,
        'hold_reason', pe.hold_reason,
        'evaluated_at', pe.evaluated_at
      ) order by pe.created_at desc)
      from public.seller_payout_eligibility pe where pe.order_id = v_order.id
    ), '[]'::jsonb)
  ) into v_result;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values(v_actor, 'lookup_order', pg_catalog.jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number, 'staff_role', v_role
  ));

  return v_result;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_lookup_order_v1"("p_order_number" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_record_inbound_request_v1"("p_buyer_id" "uuid", "p_order_number" "text", "p_category" "text", "p_subject" "text", "p_description" "text", "p_channel" "text", "p_customer_confirmed" boolean, "p_verification_method" "text", "p_intake_note" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_user auth.users%rowtype;
  v_reference text;
  v_request_id uuid;
begin
  v_role := public.customer_care_assert_staff_access('record_inbound_request', 15, 60);

  if p_customer_confirmed is not true then
    raise exception 'CUSTOMER_CONFIRMATION_REQUIRED: Record only complaints initiated and confirmed by the customer.'
      using errcode = '42501';
  end if;

  if p_channel not in ('whatsapp','phone','email')
     or p_category not in ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints','Account Problems','Technical Issues','Other Inquiries')
     or nullif(pg_catalog.btrim(coalesce(p_subject,'')), '') is null
     or pg_catalog.char_length(p_subject) > 140
     or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_description,''))) not between 15 and 5000
     or nullif(pg_catalog.btrim(coalesce(p_verification_method,'')), '') is null then
    raise exception 'Valid channel, category, subject, description and customer verification method are required.'
      using errcode = '22023';
  end if;

  if p_category in ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     and nullif(pg_catalog.btrim(coalesce(p_order_number,'')), '') is null then
    raise exception 'ORDER_NUMBER_REQUIRED: This complaint category requires a Parent Order ID.'
      using errcode = '22023';
  end if;

  if nullif(pg_catalog.btrim(coalesce(p_order_number,'')), '') is not null then
    select o.* into v_order from public.orders o
    where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(p_order_number))
      and o.buyer_id = p_buyer_id;
    if not found then
      raise exception 'ORDER_NOT_FOUND_OR_BUYER_MISMATCH: Verify the customer''s account and Parent Order ID.'
        using errcode = '42501';
    end if;
  end if;

  select u.* into v_user from auth.users u where u.id = p_buyer_id;
  if not found then raise exception 'Customer account not found.' using errcode = 'P0002'; end if;

  v_reference := 'SEL-' || pg_catalog.to_char(pg_catalog.now(),'YYYYMMDD') || '-' ||
    pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text,'-',''),1,8));

  insert into public.customer_support_requests(
    reference_number,user_id,full_name,email,phone,category,order_number,subject,description,
    channel,customer_initiated,intake_recorded_by,customer_verified_at,customer_verification_method,intake_note
  ) values (
    v_reference,p_buyer_id,
    coalesce(nullif(v_user.raw_user_meta_data->>'full_name',''),nullif(v_user.raw_user_meta_data->>'name',''),'Mteja'),
    coalesce(v_user.email,''),
    coalesce(v_user.phone, case when v_order.id is not null then v_order.delivery_phone else null end, ''),
    p_category,case when v_order.id is not null then v_order.order_number else null end,
    pg_catalog.btrim(p_subject),pg_catalog.btrim(p_description),p_channel,true,v_actor,
    pg_catalog.now(),pg_catalog.btrim(p_verification_method),nullif(pg_catalog.btrim(coalesce(p_intake_note,'')),'')
  ) returning id into v_request_id;

  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'record_inbound_request',v_request_id,pg_catalog.jsonb_build_object(
    'channel',p_channel,'buyer_id',p_buyer_id,'order_number',v_order.order_number,
    'customer_initiated',true,'verification_method',p_verification_method,'staff_role',v_role
  ));

  return pg_catalog.jsonb_build_object('request_id',v_request_id,'reference_number',v_reference);
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_record_inbound_request_v1"("p_buyer_id" "uuid", "p_order_number" "text", "p_category" "text", "p_subject" "text", "p_description" "text", "p_channel" "text", "p_customer_confirmed" boolean, "p_verification_method" "text", "p_intake_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_reveal_order_contacts_v1"("p_order_number" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  v_role := public.customer_care_assert_staff_access('reveal_order_contacts', 10, 60);

  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'CONTACT_REVEAL_REQUIRES_SENIOR_ROLE: Ask a senior agent or supervisor to reveal contacts.'
      using errcode = '42501';
  end if;

  select o.* into v_order
  from public.orders o
  where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(coalesce(p_order_number,'')));

  if not found then
    raise exception 'ORDER_NOT_FOUND: No order matches this Parent Order ID.' using errcode = 'P0002';
  end if;

  if v_role = 'senior_agent' and not exists (
    select 1
    from public.customer_support_requests r
    join public.support_ticket_assignments a on a.request_id = r.id
    where pg_catalog.upper(r.order_number) = pg_catalog.upper(v_order.order_number)
      and a.assigned_to = v_actor
  ) then
    raise exception 'ORDER_SCOPE_REQUIRED: Claim a ticket linked to this order before revealing contacts.'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'buyer', (
      select pg_catalog.jsonb_build_object(
        'name', coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name',''), 'Mteja'),
        'email', u.email,
        'account_phone', u.phone,
        'delivery_phone', v_order.delivery_phone
      ) from auth.users u where u.id = v_order.buyer_id
    ),
    'sellers', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'seller_id', oi.seller_id,
        'sub_order_number', so.sub_order_number,
        'business_name', coalesce(sa.business_name, nullif(su.raw_user_meta_data->>'business_name',''), nullif(su.raw_user_meta_data->>'full_name',''), 'Seller'),
        'phone', coalesce(sa.phone, su.phone),
        'email', su.email
      ))
      from (
        select distinct seller_id from public.order_items where order_id = v_order.id
      ) oi
      left join public.marketplace_seller_sub_orders so
        on so.order_id = v_order.id and so.seller_id = oi.seller_id
      left join public.seller_applications sa on sa.user_id = oi.seller_id
      left join auth.users su on su.id = oi.seller_id
    ), '[]'::jsonb)
  ) into v_result;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values(v_actor, 'reveal_order_contacts', pg_catalog.jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number, 'staff_role', v_role
  ));

  return v_result;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_reveal_order_contacts_v1"("p_order_number" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_send_reply_v1"("p_request_id" "uuid", "p_body" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
  v_id uuid;
begin
  v_role := public.customer_care_assert_staff_access('send_customer_reply', 20, 60);
  if p_body is null or pg_catalog.char_length(pg_catalog.btrim(p_body)) not between 1 and 10000 then
    raise exception 'Reply must contain 1 to 10000 characters' using errcode = '22023';
  end if;
  select a.assigned_to into v_assigned_to from public.support_ticket_assignments a where a.request_id = p_request_id;
  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before replying' using errcode = '42501';
  end if;
  insert into public.support_ticket_messages(request_id,sender_user_id,sender_kind,body)
  values(p_request_id,v_actor,'staff',pg_catalog.btrim(p_body)) returning id into v_id;
  update public.customer_support_requests
  set last_message_at = pg_catalog.now(),
      first_response_at = coalesce(first_response_at,pg_catalog.now()),
      updated_at = pg_catalog.now()
  where id = p_request_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'send_customer_reply',p_request_id,jsonb_build_object('message_id',v_id));
  return v_id;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_send_reply_v1"("p_request_id" "uuid", "p_body" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_update_request_status"("p_request_id" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_actor uuid := auth.uid();
begin
 if v_actor is null or not exists (
  select 1 from public.support_staff_memberships m where m.user_id=v_actor and m.is_active=true
 ) then raise exception 'Customer Care staff access required' using errcode='42501'; end if;
 if p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved','Closed') then
  raise exception 'Invalid support request status' using errcode='22023';
 end if;
 update public.customer_support_requests set status=p_status,updated_at=now() where id=p_request_id;
 if not found then raise exception 'Support request not found' using errcode='P0002'; end if;
 insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
 values(v_actor,'update_request_status',p_request_id,jsonb_build_object('new_status',p_status));
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_update_request_status"("p_request_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_update_request_status_v2"("p_request_id" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_status text;
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  select m.role
    into v_role
  from public.support_staff_memberships m
  where m.user_id = v_actor and m.is_active = true;

  if not found then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  if p_request_id is null or p_status is null
     or p_status not in ('Open', 'In Progress', 'Awaiting Customer Response', 'Resolved', 'Closed') then
    raise exception 'Valid support request ID and status are required' using errcode = '22023';
  end if;

  if v_role = 'agent'
     and p_status not in ('Open', 'In Progress', 'Awaiting Customer Response') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role = 'senior_agent'
     and p_status not in ('Open', 'In Progress', 'Awaiting Customer Response', 'Resolved') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role not in ('agent', 'senior_agent', 'supervisor', 'support_admin') then
    raise exception 'Invalid Customer Care staff role' using errcode = '42501';
  end if;

  select r.status
    into v_old_status
  from public.customer_support_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  if v_old_status is distinct from p_status then
    update public.customer_support_requests
      set status = p_status, updated_at = pg_catalog.now()
    where id = p_request_id;

    insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
    values (
      v_actor,
      'update_request_status',
      p_request_id,
      jsonb_build_object(
        'old_status', v_old_status,
        'new_status', p_status,
        'staff_role', v_role
      )
    );
  end if;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_update_request_status_v2"("p_request_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_update_request_status_v3"("p_request_id" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_status text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('update_request_status', 10, 60);

  if p_request_id is null or p_status is null
     or p_status not in ('Open', 'In Progress', 'Awaiting Customer Response', 'Resolved', 'Closed') then
    raise exception 'Valid support request ID and status are required' using errcode = '22023';
  end if;

  if v_role = 'agent'
     and p_status not in ('Open', 'In Progress', 'Awaiting Customer Response') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role = 'senior_agent'
     and p_status not in ('Open', 'In Progress', 'Awaiting Customer Response', 'Resolved') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role not in ('agent', 'senior_agent', 'supervisor', 'support_admin') then
    raise exception 'Invalid Customer Care staff role' using errcode = '42501';
  end if;

  select r.status, a.assigned_to
    into v_old_status, v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id
  for update of r;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  if v_assigned_to is distinct from v_actor and v_role <> 'supervisor' then
    raise exception 'Claim this request before changing its status'
      using errcode = '42501';
  end if;

  if v_old_status is distinct from p_status then
    update public.customer_support_requests
      set status = p_status, updated_at = pg_catalog.now()
    where id = p_request_id;
  end if;

  -- Record successful attempts even when the selected status was unchanged.
  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'update_request_status', p_request_id,
    jsonb_build_object(
      'old_status', v_old_status,
      'new_status', p_status,
      'changed', v_old_status is distinct from p_status,
      'staff_role', v_role
    ));
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_update_request_status_v3"("p_request_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_update_request_status_v4"("p_request_id" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_status text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('update_request_status', 10, 60);
  if p_request_id is null or p_status is null
     or p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved','Closed') then
    raise exception 'Valid support request ID and status are required' using errcode = '22023';
  end if;
  if v_role = 'agent' and p_status not in ('Open','In Progress','Awaiting Customer Response') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role = 'senior_agent' and p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role not in ('agent','senior_agent','supervisor','support_admin') then
    raise exception 'Invalid Customer Care staff role' using errcode = '42501';
  end if;
  select r.status,a.assigned_to into v_old_status,v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id
  for update of r;
  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;
  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before changing its status' using errcode = '42501';
  end if;
  update public.customer_support_requests
  set status = p_status,
      updated_at = pg_catalog.now(),
      resolved_at = case when p_status = 'Resolved' then coalesce(resolved_at,pg_catalog.now()) when p_status in ('Open','In Progress','Awaiting Customer Response') then null else resolved_at end,
      closed_at = case when p_status = 'Closed' then coalesce(closed_at,pg_catalog.now()) when p_status <> 'Closed' then null else closed_at end
  where id = p_request_id;
  if v_old_status is distinct from p_status then
    insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
    values(v_actor,'update_request_status',p_request_id,jsonb_build_object(
      'old_status',v_old_status,'new_status',p_status,'staff_role',v_role
    ));
  end if;
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_update_request_status_v4"("p_request_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_staff_update_ticket_fields_v1"("p_request_id" "uuid", "p_priority" "text", "p_department" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_priority text;
  v_old_department text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('update_ticket_fields', 15, 60);
  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'Senior staff permission required to change ticket priority or department' using errcode = '42501';
  end if;
  if p_priority is null or p_department is null
     or p_priority not in ('low','normal','high','urgent')
     or p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Invalid ticket priority or department' using errcode = '22023';
  end if;
  select r.priority,r.department into v_old_priority,v_old_department
  from public.customer_support_requests r
  where r.id = p_request_id
  for update;
  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;
  select a.assigned_to into v_assigned_to
  from public.support_ticket_assignments a
  where a.request_id = p_request_id;
  if v_role not in ('supervisor','support_admin')
     and v_assigned_to is distinct from v_actor then
    raise exception 'Claim this request before changing its priority or department' using errcode = '42501';
  end if;
  update public.customer_support_requests
  set priority = p_priority, department = p_department, updated_at = pg_catalog.now()
  where id = p_request_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'update_ticket_fields',p_request_id,jsonb_build_object(
    'old_priority',v_old_priority,'new_priority',p_priority,
    'old_department',v_old_department,'new_department',p_department
  ));
end;
$$;


ALTER FUNCTION "public"."customer_care_staff_update_ticket_fields_v1"("p_request_id" "uuid", "p_priority" "text", "p_department" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_care_validate_ticket_order_link_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order_id uuid;
  v_order_number text;
  v_staff boolean := false;
begin
  select exists (
    select 1 from public.support_staff_memberships m
    where m.user_id = auth.uid() and m.is_active = true
  ) into v_staff;

  if not v_staff then
    new.channel := 'website';
    new.intake_recorded_by := null;
    new.intake_note := null;
    new.customer_verified_at := null;
    new.customer_verification_method := null;
  end if;

  if new.category in ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     and nullif(pg_catalog.btrim(coalesce(new.order_number,'')), '') is null then
    raise exception 'ORDER_NUMBER_REQUIRED: Please enter the Parent Order ID for this request.'
      using errcode = '22023';
  end if;

  if nullif(pg_catalog.btrim(coalesce(new.order_number,'')), '') is not null then
    select o.id, o.order_number
      into v_order_id, v_order_number
    from public.orders o
    where pg_catalog.upper(o.order_number) = pg_catalog.upper(pg_catalog.btrim(new.order_number))
      and o.buyer_id = new.user_id;

    if not found then
      raise exception 'ORDER_NOT_FOUND_OR_NOT_OWNED: This order number does not belong to this customer account.'
        using errcode = '42501';
    end if;

    new.order_number := v_order_number;

    if new.order_item_id is not null and not exists (
      select 1 from public.order_items oi
      where oi.id = new.order_item_id
        and oi.order_id = v_order_id
    ) then
      raise exception 'ORDER_ITEM_MISMATCH: The selected item does not belong to this order.'
        using errcode = '22023';
    end if;
  elsif new.order_item_id is not null then
    raise exception 'ORDER_NUMBER_REQUIRED: An item cannot be linked without its parent order.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."customer_care_validate_ticket_order_link_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."customer_feedback_submit_v1"("p_message" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_actor uuid;    v_message text;
    v_recent_count integer;
    v_feedback_id uuid;
BEGIN
    v_actor := auth.uid();

    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    v_message := pg_catalog.btrim(COALESCE(p_message, ''));

    IF pg_catalog.char_length(v_message) < 10
       OR pg_catalog.char_length(v_message) > 3000 THEN
        RAISE EXCEPTION 'Feedback must be between 10 and 3000 characters'
            USING ERRCODE = '22023';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(v_actor::text, 0)
    );

    SELECT pg_catalog.count(*)::integer
    INTO v_recent_count
    FROM public.customer_feedback
    WHERE user_id = v_actor
      AND created_at > pg_catalog.now() - interval '10 minutes';

    IF v_recent_count >= 5 THEN
        RAISE EXCEPTION 'Feedback submission limit reached'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.customer_feedback (user_id, message)
    VALUES (v_actor, v_message)
    RETURNING id INTO v_feedback_id;

    RETURN v_feedback_id;
END;
$$;


ALTER FUNCTION "public"."customer_feedback_submit_v1"("p_message" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_seller_payment_method"("p_method_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ SELECT private.delete_seller_payment_method(p_method_id); $$;


ALTER FUNCTION "public"."delete_seller_payment_method"("p_method_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."expire_due_premium_subscriptions"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  -- EXECUTE is granted only to postgres and service_role.
  WITH due AS (
    SELECT id, seller_id, status AS old_status
    FROM public.premium_subscriptions
    WHERE status IN ('active', 'suspended')
      AND expires_at IS NOT NULL
      AND expires_at <= now()
    FOR UPDATE SKIP LOCKED
  ),
  expired AS (
    UPDATE public.premium_subscriptions ps
    SET status = 'expired', updated_at = now()
    FROM due d
    WHERE ps.id = d.id
    RETURNING ps.id, ps.seller_id, d.old_status
  )
  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status, note
  )
  SELECT id, seller_id, 'expired', old_status, 'expired',
    'Membership period ended; ordinary product listings remain unchanged.'
  FROM expired;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."expire_due_premium_subscriptions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."expire_unpaid_marketplace_orders"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_expired_count integer := 0;
BEGIN
  -- Lock each eligible order. SKIP LOCKED avoids competing workers.
  FOR v_order IN
    SELECT o.id
    FROM public.orders o
    WHERE o.status = 'pending'
      AND o.payment_expires_at IS NOT NULL
      AND o.payment_expires_at <= now()
    ORDER BY o.payment_expires_at, o.id
    FOR UPDATE SKIP LOCKED
  LOOP
    -- The status condition is a second guard against racing updates.
    UPDATE public.orders
    SET status = 'expired',
        updated_at = now()
    WHERE id = v_order.id
      AND status = 'pending';

    IF FOUND THEN
      -- Restore stock and cancel each still-pending line exactly once.
      FOR v_item IN
        SELECT oi.id, oi.product_id, oi.quantity, oi.status
        FROM public.order_items oi
        WHERE oi.order_id = v_order.id
          AND oi.status = 'pending'
        ORDER BY oi.id
        FOR UPDATE
      LOOP
        UPDATE public.products
        SET stock = stock + v_item.quantity
        WHERE id = v_item.product_id;

        UPDATE public.order_items
        SET status = 'cancelled'
        WHERE id = v_item.id
          AND status = 'pending';

        IF FOUND THEN
          INSERT INTO public.order_status_history (
            order_item_id,
            old_status,
            new_status,
            changed_by,
            note
          )
          VALUES (
            v_item.id,
            'pending',
            'cancelled',
            NULL,
            'Oda ime-expire baada ya dakika 30 bila uthibitisho wa malipo. Stock imerejeshwa na mfumo.'
          );
        END IF;
      END LOOP;

      v_expired_count := v_expired_count + 1;
    END IF;
  END LOOP;

  RETURN v_expired_count;
END;
$$;


ALTER FUNCTION "public"."expire_unpaid_marketplace_orders"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_premium_product_badge_status"("p_product_ids" bigint[]) RETURNS TABLE("product_id" bigint, "is_premium" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    p.id,
    COALESCE(
      sa.status = 'approved'
      AND ps.status = 'active'
      AND ps.expires_at > now(),
      false
    ) AS is_premium
  FROM public.products p
  LEFT JOIN public.seller_applications sa ON sa.user_id = p.seller_id
  LEFT JOIN public.premium_subscriptions ps ON ps.seller_id = p.seller_id
  WHERE p.id = ANY(COALESCE(p_product_ids, ARRAY[]::bigint[]))
    AND p.is_active = true
    AND p.status = 'active'
    AND p.moderation_status = 'approved'
    AND p.stock > 0
    AND p.archived_at IS NULL;
$$;


ALTER FUNCTION "public"."get_premium_product_badge_status"("p_product_ids" bigint[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_premium_showcase_products"("p_limit" integer DEFAULT 12) RETURNS TABLE("product_id" bigint, "product_name" "text", "price" numeric, "category" "text", "image_url" "text", "stock" integer, "seller_name" "text", "membership_expires_at" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  WITH eligible AS (
    SELECT
      p.id,
      p.name,
      p.price,
      p.category,
      p.image_url,
      p.stock,
      p.seller_id,
      sa.business_name,
      ps.expires_at,
      row_number() OVER (
        PARTITION BY p.seller_id
        ORDER BY md5(p.id::text || current_date::text)
      ) AS seller_product_position,
      dense_rank() OVER (
        ORDER BY md5(p.seller_id::text || current_date::text)
      ) AS seller_rotation_position
    FROM public.products p
    JOIN public.seller_applications sa
      ON sa.user_id = p.seller_id AND sa.status = 'approved'
    JOIN public.premium_subscriptions ps
      ON ps.seller_id = p.seller_id
     AND ps.status = 'active'
     AND ps.expires_at > now()
    WHERE p.is_active = true
      AND p.status = 'active'
      AND p.moderation_status = 'approved'
      AND p.stock > 0
      AND p.archived_at IS NULL
  )
  SELECT
    e.id, e.name, e.price, e.category, e.image_url, e.stock,
    e.business_name, e.expires_at
  FROM eligible e
  WHERE e.seller_product_position = 1
  ORDER BY e.seller_rotation_position
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 24);
$$;


ALTER FUNCTION "public"."get_premium_showcase_products"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_selbu_commission_quote_v1"("p_seller_price" numeric) RETURNS TABLE("commission_rate" numeric, "commission_amount" numeric, "customer_price" numeric)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_tier_count integer;
  v_rate numeric;
  v_commission numeric;
BEGIN
  IF p_seller_price IS NULL OR p_seller_price <= 0 THEN
    RAISE EXCEPTION 'Enter a valid seller price' USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer, max(t.commission_rate)::numeric
    INTO v_tier_count, v_rate
  FROM public.marketplace_commission_tiers t
  WHERE (t.min_price_exclusive IS NULL OR p_seller_price > t.min_price_exclusive)
    AND (t.max_price_inclusive IS NULL OR p_seller_price <= t.max_price_inclusive);

  IF v_tier_count <> 1 THEN
    RAISE EXCEPTION 'Commission tier is not configured uniquely for this price' USING ERRCODE = '22023';
  END IF;

  v_commission := pg_catalog.round(p_seller_price * v_rate / 100, 2);
  RETURN QUERY SELECT v_rate, v_commission, p_seller_price + v_commission;
END;
$$;


ALTER FUNCTION "public"."get_selbu_commission_quote_v1"("p_seller_price" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_selbu_product_customer_prices"("p_product_ids" bigint[]) RETURNS TABLE("product_id" bigint, "effective_seller_price" numeric, "customer_price" numeric, "original_customer_price" numeric, "original_seller_price" numeric)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_product_ids IS NULL OR pg_catalog.cardinality(p_product_ids) = 0
     OR pg_catalog.cardinality(p_product_ids) > 30 THEN
    RAISE EXCEPTION 'Provide between 1 and 30 product IDs' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    pricing.effective_price,
    pg_catalog.round(
      pricing.effective_price +
      pg_catalog.round(pricing.effective_price * tier.commission_rate / 100, 2),
      2
    ) AS customer_price,
    CASE WHEN offer.offer_price IS NOT NULL THEN
      pg_catalog.round(
        p.price +
        pg_catalog.round(p.price * original_tier.commission_rate / 100, 2),
        2
      )
    ELSE NULL END AS original_customer_price,
    CASE WHEN offer.offer_price IS NOT NULL THEN p.price ELSE NULL END AS original_seller_price
  FROM public.products p
  LEFT JOIN LATERAL (
    SELECT o.offer_price
    FROM public.product_price_offers o
    WHERE o.product_id = p.id
      AND o.seller_id = p.seller_id
      AND o.is_active = true
      AND o.starts_at <= pg_catalog.now()
      AND (o.ends_at IS NULL OR o.ends_at > pg_catalog.now())
      AND o.original_price = p.price
      AND o.offer_price > 0
      AND o.offer_price < p.price
    ORDER BY o.starts_at DESC, o.created_at DESC
    LIMIT 1
  ) offer ON true
  CROSS JOIN LATERAL (
    SELECT coalesce(offer.offer_price, p.price)::numeric AS effective_price
  ) pricing
  CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
    FROM public.marketplace_commission_tiers t
    WHERE (t.min_price_exclusive IS NULL OR pricing.effective_price > t.min_price_exclusive)
      AND (t.max_price_inclusive IS NULL OR pricing.effective_price <= t.max_price_inclusive)
  ) tier
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
    FROM public.marketplace_commission_tiers t
    WHERE (t.min_price_exclusive IS NULL OR p.price > t.min_price_exclusive)
      AND (t.max_price_inclusive IS NULL OR p.price <= t.max_price_inclusive)
  ) original_tier ON true
  WHERE p.id = ANY(p_product_ids)
    AND p.is_active = true
    AND p.status = 'active'
    AND p.moderation_status = 'approved'
    AND p.stock > 0
    AND p.archived_at IS NULL
    AND tier.tier_count = 1;
END;
$$;


ALTER FUNCTION "public"."get_selbu_product_customer_prices"("p_product_ids" bigint[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_seller_payment_methods"() RETURNS TABLE("id" "uuid", "method_type" "text", "provider" "text", "account_holder_name" "text", "account_last4" "text", "is_active" boolean, "is_primary" boolean, "updated_at" timestamp with time zone)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ SELECT * FROM private.get_seller_payment_methods(); $$;


ALTER FUNCTION "public"."get_seller_payment_methods"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_service_booking_contacts_v1"("p_booking_id" "uuid") RETURNS TABLE("buyer_phone" "text", "provider_contact" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  RETURN QUERY
  SELECT bp.buyer_phone, sp.provider_contact
  FROM public.service_bookings b
  JOIN public.service_booking_private bp ON bp.booking_id = b.id
  JOIN public.marketplace_service_private sp ON sp.service_id = b.service_id
  WHERE b.id = p_booking_id
    AND b.payment_status = 'paid'
    AND b.buyer_received_at IS NULL
    AND (b.buyer_id = v_user OR b.provider_id = v_user);
  IF NOT FOUND THEN RAISE EXCEPTION 'Contacts are unavailable until verified payment and remain hidden after receipt' USING ERRCODE = '42501'; END IF;
END;
$$;


ALTER FUNCTION "public"."get_service_booking_contacts_v1"("p_booking_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_fulfillment_during_item_refund_countdown"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_refund record;
BEGIN
  -- If buyer confirms receipt during the countdown, stop the automatic refund
  -- and route the request into return review instead.
  IF NEW.status = 'delivered' AND OLD.status = 'shipped' THEN
    FOR v_refund IN
      SELECT id, request_status
      FROM public.order_item_refund_requests
      WHERE order_item_id = NEW.id
        AND request_status IN ('countdown_active', 'mobile_money_pending_provider')
      FOR UPDATE
    LOOP
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_refund.id;

      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      )
      VALUES (
        v_refund.id, NULL, v_refund.request_status, 'return_review_required',
        'Buyer amethibitisha kupokea bidhaa wakati refund countdown/provider processing ilikuwa inaendelea. Automatic refund imesimamishwa; return review inahitajika.'
      );
    END LOOP;

    RETURN NEW;
  END IF;

  IF NEW.status IN ('processing', 'shipped')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND EXISTS (
       SELECT 1
       FROM public.order_item_refund_requests rr
       WHERE rr.order_item_id = NEW.id
         AND rr.request_status IN (
           'countdown_active', 'return_review_required',
           'mobile_money_pending_provider'
         )
     ) THEN
    RAISE EXCEPTION 'Bidhaa hii ina ombi la refund linalosubiri. Usibadilishe hatua ya fulfillment kwa sasa.';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_fulfillment_during_item_refund_countdown"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_seller_fulfillment_during_cancellation"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.status IN ('processing', 'shipped')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND EXISTS (
       SELECT 1
       FROM public.order_cancellation_requests cr
       WHERE cr.order_id = NEW.order_id
         AND cr.request_status IN (
           'auto_approved_refund_pending', 'under_review',
           'return_refund_required', 'approved_refund_pending', 'refund_processing'
         )
     ) THEN
    RAISE EXCEPTION 'Oda ina ombi la cancellation/return linalosubiri utatuzi. Usafirishaji umesitishwa kwa muda.';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_seller_fulfillment_during_cancellation"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_order_buyer"("p_order_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.id = p_order_id
      AND o.buyer_id = (SELECT auth.uid())
  );
$$;


ALTER FUNCTION "public"."is_order_buyer"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_order_seller"("p_order_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.seller_id = (SELECT auth.uid())
  );
$$;


ALTER FUNCTION "public"."is_order_seller"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_service_booking_received_v1"("p_booking_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.service_bookings
  SET status = 'completed', buyer_received_at = pg_catalog.now(), payout_eligible_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = p_booking_id AND buyer_id = auth.uid() AND payment_status = 'paid' AND buyer_received_at IS NULL
    AND status IN ('paid','in_progress');
  RETURN FOUND;
END;
$$;


ALTER FUNCTION "public"."mark_service_booking_received_v1"("p_booking_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."marketplace_ensure_seller_sub_order_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.marketplace_seller_sub_orders(order_id, seller_id, sub_order_number)
  values (
    new.order_id,
    new.seller_id,
    'SEL-SUB-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-' ||
      pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8))
  )
  on conflict (order_id, seller_id) do nothing;
  return new;
end;
$$;


ALTER FUNCTION "public"."marketplace_ensure_seller_sub_order_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_accept_staff_invite_v1"("p_invitation_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_email text := pg_catalog.lower(coalesce(auth.jwt()->>'email',''));
  v_verified boolean := coalesce((auth.jwt()->>'email_verified')::boolean,false);
  v_invite public.platform_staff_invitations%rowtype;
begin
  if v_actor is null then
    raise exception 'Sign in before accepting a staff invitation' using errcode = '42501';
  end if;
  if not v_verified then
    raise exception 'Verify your email address before accepting this invitation' using errcode = '42501';
  end if;

  select * into v_invite
  from public.platform_staff_invitations
  where id = p_invitation_id
  for update;
  if not found or v_invite.revoked_at is not null or v_invite.accepted_at is not null
     or v_invite.expires_at <= pg_catalog.now() then
    raise exception 'Invitation is invalid, expired, already used, or revoked' using errcode = '22023';
  end if;
  if v_invite.email <> v_email then
    raise exception 'This invitation belongs to a different verified email address' using errcode = '42501';
  end if;

  insert into public.support_staff_memberships(user_id,role,is_active,department,permissions)
  values(v_actor,v_invite.role,true,v_invite.department,v_invite.permissions)
  on conflict(user_id) do update
    set role = excluded.role,
        is_active = true,
        department = excluded.department,
        permissions = excluded.permissions,
        updated_at = pg_catalog.now();

  update public.platform_staff_invitations
  set accepted_by = v_actor, accepted_at = pg_catalog.now()
  where id = p_invitation_id;

  insert into public.platform_staff_audit_logs(actor_user_id,target_user_id,action,details)
  values(v_actor,v_actor,'accept_staff_invitation',
    jsonb_build_object('invitation_id',p_invitation_id,'role',v_invite.role,'department',v_invite.department));
end;
$$;


ALTER FUNCTION "public"."platform_accept_staff_invite_v1"("p_invitation_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_admin_create_staff_invite_v1"("p_email" "text", "p_role" "text", "p_department" "text", "p_permissions" "jsonb" DEFAULT NULL::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_id uuid := pg_catalog.gen_random_uuid();
  v_permissions jsonb;
  v_allowed_actions text[] := array[
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
    'list_team','update_ticket_fields','lookup_order'
  ];
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  if p_email is null or pg_catalog.length(pg_catalog.btrim(p_email)) > 320
     or pg_catalog.btrim(p_email) !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
    raise exception 'A valid staff email address is required' using errcode = '22023';
  end if;
  if p_role is null or p_role not in ('agent','senior_agent','supervisor','support_admin') then
    raise exception 'Valid staff role is required' using errcode = '22023';
  end if;
  if p_department is null or p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Valid staff department is required' using errcode = '22023';
  end if;

  v_permissions := coalesce(p_permissions,
    jsonb_build_object('actions',
      case p_role
        when 'agent' then jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','add_internal_note','send_customer_reply')
        when 'senior_agent' then jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','add_internal_note','send_customer_reply','escalate_ticket','update_ticket_fields')
        else jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','assign_ticket','add_internal_note','send_customer_reply','escalate_ticket','list_team','update_ticket_fields','lookup_order')
      end
    )
  );
  if pg_catalog.jsonb_typeof(v_permissions) <> 'object'
     or pg_catalog.jsonb_typeof(v_permissions->'actions') <> 'array'
     or exists (
       select 1 from pg_catalog.jsonb_array_elements_text(v_permissions->'actions') as item(action)
       where not (item.action = any(v_allowed_actions))
     ) then
    raise exception 'Invalid staff permissions payload' using errcode = '22023';
  end if;

  insert into public.platform_staff_invitations(id,email,role,department,permissions,created_by)
  values(v_id,pg_catalog.lower(pg_catalog.btrim(p_email)),p_role,p_department,v_permissions,auth.uid());

  insert into public.platform_staff_audit_logs(actor_user_id,action,details)
  values(auth.uid(),'create_staff_invitation',
    jsonb_build_object('invitation_id',v_id,'email',pg_catalog.lower(pg_catalog.btrim(p_email)),'role',p_role,'department',p_department));

  return v_id;
end;
$_$;


ALTER FUNCTION "public"."platform_admin_create_staff_invite_v1"("p_email" "text", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_admin_list_staff_v1"() RETURNS TABLE("user_id" "uuid", "email" "text", "display_name" "text", "role" "text", "department" "text", "permissions" "jsonb", "is_active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;

  insert into public.platform_staff_audit_logs(actor_user_id,action,details)
  values(auth.uid(),'list_staff',jsonb_build_object('source','admin_staff_management'));

  return query
  select m.user_id,u.email,
    coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),'Staff')::text,
    m.role,m.department,m.permissions,m.is_active,m.created_at,m.updated_at
  from public.support_staff_memberships m
  join auth.users u on u.id = m.user_id
  order by m.is_active desc,m.role,m.created_at desc;
end;
$$;


ALTER FUNCTION "public"."platform_admin_list_staff_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_admin_revoke_staff_invite_v1"("p_invitation_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  update public.platform_staff_invitations
  set revoked_at = pg_catalog.now()
  where id = p_invitation_id and accepted_at is null and revoked_at is null;
  if not found then
    raise exception 'Pending invitation not found' using errcode = 'P0002';
  end if;
  insert into public.platform_staff_audit_logs(actor_user_id,action,details)
  values(auth.uid(),'revoke_staff_invitation',jsonb_build_object('invitation_id',p_invitation_id));
end;
$$;


ALTER FUNCTION "public"."platform_admin_revoke_staff_invite_v1"("p_invitation_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_admin_revoke_staff_v1"("p_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'Staff user ID is required' using errcode = '22023';
  end if;

  update public.support_staff_memberships
  set is_active = false, updated_at = pg_catalog.now()
  where user_id = p_user_id;

  insert into public.platform_staff_audit_logs(actor_user_id,target_user_id,action,details)
  values(auth.uid(),p_user_id,'revoke_staff_membership','{}'::jsonb);
end;
$$;


ALTER FUNCTION "public"."platform_admin_revoke_staff_v1"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_admin_set_account_status_v1"("p_user_id" "uuid", "p_status" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  if p_user_id is null or p_status not in ('active','suspended') then
    raise exception 'Valid account and status are required' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() and p_status = 'suspended' then
    raise exception 'A super-admin cannot suspend their own account' using errcode = '42501';
  end if;
  if p_reason is not null and pg_catalog.char_length(p_reason) > 1000 then
    raise exception 'Reason is too long' using errcode = '22023';
  end if;

  insert into public.platform_account_access(user_id,status,reason,updated_by)
  values(p_user_id,p_status,nullif(pg_catalog.btrim(p_reason),''),auth.uid())
  on conflict(user_id) do update
    set status = excluded.status, reason = excluded.reason,
        updated_by = excluded.updated_by, updated_at = pg_catalog.now();

  insert into public.platform_staff_audit_logs(actor_user_id,target_user_id,action,details)
  values(auth.uid(),p_user_id,'set_account_status',
    jsonb_build_object('status',p_status,'reason',p_reason));
end;
$$;


ALTER FUNCTION "public"."platform_admin_set_account_status_v1"("p_user_id" "uuid", "p_status" "text", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_admin_set_staff_v1"("p_user_id" "uuid", "p_role" "text", "p_department" "text", "p_permissions" "jsonb" DEFAULT NULL::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_permissions jsonb;
  v_allowed_actions text[] := array[
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
    'list_team','update_ticket_fields','lookup_order'
  ];
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  if p_user_id is null or p_role not in ('agent','senior_agent','supervisor','support_admin') then
    raise exception 'Valid user and staff role are required' using errcode = '22023';
  end if;
  if p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Invalid staff department' using errcode = '22023';
  end if;

  v_permissions := coalesce(p_permissions,
    jsonb_build_object('actions',
      case p_role
        when 'agent' then jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','add_internal_note','send_customer_reply')
        when 'senior_agent' then jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','add_internal_note','send_customer_reply','escalate_ticket','update_ticket_fields')
        else jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','assign_ticket','add_internal_note','send_customer_reply','escalate_ticket','list_team','update_ticket_fields','lookup_order')
      end
    )
  );

  if jsonb_typeof(v_permissions) <> 'object'
     or jsonb_typeof(v_permissions->'actions') <> 'array'
     or exists (
       select 1 from jsonb_array_elements_text(v_permissions->'actions') as item(action)
       where not (item.action = any(v_allowed_actions))
     ) then
    raise exception 'Invalid staff permissions payload' using errcode = '22023';
  end if;

  insert into public.support_staff_memberships(user_id,role,is_active,department,permissions)
  values(p_user_id,p_role,true,p_department,v_permissions)
  on conflict(user_id) do update
    set role = excluded.role,
        is_active = true,
        department = excluded.department,
        permissions = excluded.permissions,
        updated_at = pg_catalog.now();

  insert into public.platform_staff_audit_logs(actor_user_id,target_user_id,action,details)
  values(auth.uid(),p_user_id,'upsert_staff_membership',
    jsonb_build_object('role',p_role,'department',p_department,'permissions',v_permissions));
end;
$$;


ALTER FUNCTION "public"."platform_admin_set_staff_v1"("p_user_id" "uuid", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_is_current_user_super_admin_v1"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.platform_super_admins a where a.user_id = auth.uid()
  );
$$;


ALTER FUNCTION "public"."platform_is_current_user_super_admin_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."platform_my_access_context_v1"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT pg_catalog.jsonb_build_object(
    'account_status', COALESCE((
      SELECT a.status FROM public.platform_account_access a
      WHERE a.user_id = auth.uid()
    ), 'active'),
    'is_platform_super_admin', EXISTS (
      SELECT 1 FROM public.platform_super_admins a
      WHERE a.user_id = auth.uid()
    ),
    'is_marketplace_admin', EXISTS (
      SELECT 1 FROM public.marketplace_admins ma
      WHERE ma.user_id = auth.uid()
    ),
    'staff_role', (
      SELECT m.role FROM public.support_staff_memberships m
      WHERE m.user_id = auth.uid() AND m.is_active = true
      LIMIT 1
    ),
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
$$;


ALTER FUNCTION "public"."platform_my_access_context_v1"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."platform_my_access_context_v1"() IS 'Returns only the current authenticated user account status, own active buyer/seller roles, own seller application status, own staff role and own platform super-admin flag.';



CREATE OR REPLACE FUNCTION "public"."platform_my_account_status_v1"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(
    (select a.status from public.platform_account_access a where a.user_id = auth.uid()),
    'active'
  );
$$;


ALTER FUNCTION "public"."platform_my_account_status_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_due_order_item_refund_requests"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_candidate record;
  v_request record;
  v_payment record;
  v_wallet record;
  v_existing_refunds numeric(14,2);
  v_new_balance numeric(14,2);
  v_old_item_status text;
  v_total_items integer;
  v_resolved_items integer;
  v_delivered_items integer;
  v_processed integer := 0;
BEGIN
  FOR v_candidate IN
    SELECT id, order_item_id
    FROM public.order_item_refund_requests
    WHERE request_status = 'countdown_active'
      AND auto_process_at <= now()
    ORDER BY auto_process_at, created_at
  LOOP
    -- Lock item first, then its request, then its payment. This matches buyer
    -- receipt/submission lock order and lets concurrent workers skip busy items.
    SELECT status
    INTO v_old_item_status
    FROM public.order_items
    WHERE id = v_candidate.order_item_id
    FOR UPDATE SKIP LOCKED;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    SELECT *
    INTO v_request
    FROM public.order_item_refund_requests
    WHERE id = v_candidate.id
      AND request_status = 'countdown_active'
      AND auto_process_at <= now()
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    IF v_old_item_status = 'delivered' THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;

      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      ) VALUES (
        v_request.id, NULL, 'countdown_active', 'return_review_required',
        'Bidhaa imethibitishwa kupokelewa kabla ya refund countdown kuchakatwa. Automatic refund imesimamishwa.'
      );
      CONTINUE;
    END IF;

    SELECT id, order_id, buyer_id, amount, currency
    INTO v_payment
    FROM public.marketplace_payment_transactions
    WHERE id = v_request.payment_transaction_id
    FOR UPDATE;

    IF NOT FOUND THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;
      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      ) VALUES (
        v_request.id, NULL, 'countdown_active', 'return_review_required',
        'Refund imesimamishwa kwa sababu rekodi ya malipo yaliyothibitishwa haipatikani.'
      );
      CONTINUE;
    END IF;

    IF v_request.refund_method = 'mobile_money' THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'mobile_money_pending_provider',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;

      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      )
      VALUES (
        v_request.id, NULL, 'countdown_active', 'mobile_money_pending_provider',
        'Countdown ya dakika 15 imeisha. Ombi linasubiri provider wa Mobile Money; hakuna fedha zilizotumwa.'
      );

      INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
      VALUES (
        v_request.buyer_id, v_request.order_id, v_request.order_item_id,
        'Refund inasubiri Mobile Money provider',
        'Muda wa dakika 15 umeisha. Ombi lako linasubiri kuunganishwa/kuthibitishwa na provider wa Mobile Money. Hakuna fedha zilizotumwa bado.',
        'order_update'
      );

      v_processed := v_processed + 1;
      CONTINUE;
    END IF;
    SELECT
      COALESCE((SELECT sum(rt.amount)
        FROM public.marketplace_refund_transactions rt
        WHERE rt.payment_transaction_id = v_payment.id), 0)
      +
      COALESCE((SELECT sum(wt.amount)
        FROM public.selbu_wallet_transactions wt
        WHERE wt.payment_transaction_id = v_payment.id), 0)
    INTO v_existing_refunds;

    IF v_existing_refunds + v_request.item_refund_amount > v_payment.amount THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;
      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      ) VALUES (
        v_request.id, NULL, 'countdown_active', 'return_review_required',
        'Automatic refund imesimamishwa kwa sababu jumla ya refunds ingeweza kuzidi malipo yaliyothibitishwa.'
      );
      CONTINUE;
    END IF;

    INSERT INTO public.selbu_wallet_accounts (user_id, currency)
    VALUES (v_request.buyer_id, 'TZS')
    ON CONFLICT (user_id) DO NOTHING;

    SELECT id, balance
    INTO v_wallet
    FROM public.selbu_wallet_accounts
    WHERE user_id = v_request.buyer_id
    FOR UPDATE;

    v_new_balance := v_wallet.balance + v_request.item_refund_amount;

    UPDATE public.selbu_wallet_accounts
    SET balance = v_new_balance, updated_at = now()
    WHERE id = v_wallet.id;

    INSERT INTO public.selbu_wallet_transactions (
      wallet_account_id, user_id, payment_transaction_id,
      refund_request_id, transaction_type, amount, currency,
      balance_after, description
    )
    VALUES (
      v_wallet.id, v_request.buyer_id, v_payment.id,
      v_request.id, 'refund_credit', v_request.item_refund_amount, 'TZS',
      v_new_balance, 'Refund ya bidhaa ' || v_request.order_item_id::text ||
        ' — ombi ' || v_request.request_reference
    );

    -- Inventory is restored only if the item never entered dispatch.
    IF v_old_item_status IN ('pending', 'processing') THEN
      UPDATE public.products p
      SET stock = p.stock + oi.quantity
      FROM public.order_items oi
      WHERE oi.id = v_request.order_item_id
        AND oi.product_id = p.id;
    END IF;

    IF v_old_item_status IN ('pending', 'processing', 'shipped') THEN
      UPDATE public.order_items
      SET status = 'refunded'
      WHERE id = v_request.order_item_id
        AND status = v_old_item_status;

      INSERT INTO public.order_status_history (
        order_item_id, old_status, new_status, changed_by, note
      )
      VALUES (
        v_request.order_item_id, v_old_item_status, 'refunded', NULL,
        'SELBU Wallet refund imewekwa baada ya countdown ya dakika 15. Reference: ' ||
          v_request.request_reference ||
          CASE WHEN v_request.recovery_required
            THEN '. Seller amepewa jukumu la kuratibu kurejesha mzigo uliokuwa safarini.'
            ELSE ''
          END
      );
    END IF;

    UPDATE public.order_item_refund_requests
    SET request_status = 'wallet_credited',
        processed_at = now(),
        updated_at = now()
    WHERE id = v_request.id;

    INSERT INTO public.order_item_refund_request_history (
      request_id, actor_id, old_status, new_status, note
    )
    VALUES (
      v_request.id, NULL, 'countdown_active', 'wallet_credited',
      'TSh ' || v_request.item_refund_amount::text ||
        ' zimeongezwa kwenye SELBU Wallet. Transaction ledger imerekodiwa.'
    );

    -- Recalculate the parent status without cancelling unrelated seller items.
    SELECT
      COUNT(*)::integer,
      COUNT(*) FILTER (WHERE status IN ('delivered', 'cancelled', 'refunded'))::integer,
      COUNT(*) FILTER (WHERE status = 'delivered')::integer
    INTO v_total_items, v_resolved_items, v_delivered_items
    FROM public.order_items
    WHERE order_id = v_request.order_id;

    IF v_total_items > 0 AND v_resolved_items = v_total_items THEN
      UPDATE public.orders
      SET status = CASE WHEN v_delivered_items > 0 THEN 'delivered' ELSE 'refunded' END,
          updated_at = now()
      WHERE id = v_request.order_id
        AND status IN ('paid', 'processing', 'shipped', 'delivered');
    ELSE
      UPDATE public.orders
      SET status = CASE
        WHEN EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_request.order_id AND status IN ('processing', 'shipped')) THEN 'processing'
        ELSE 'paid'
      END,
      updated_at = now()
      WHERE id = v_request.order_id
        AND status IN ('paid', 'processing', 'shipped');
    END IF;

    INSERT INTO public.marketplace_order_events (
      order_id, order_item_id, event_type, previous_status, new_status,
      actor_id, actor_source, metadata
    )
    VALUES (
      v_request.order_id, v_request.order_item_id, 'item_refund_wallet_credited',
      'countdown_active', 'wallet_credited', NULL, 'system',
      jsonb_build_object(
        'request_id', v_request.id,
        'request_reference', v_request.request_reference,
        'amount', v_request.item_refund_amount,
        'currency', 'TZS',
        'wallet_account_id', v_wallet.id,
        'recovery_required', v_request.recovery_required
      )
    );

    INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
    VALUES
    (
      v_request.buyer_id, v_request.order_id, v_request.order_item_id,
      'Refund imeongezwa kwenye SELBU Wallet',
      'TSh ' || v_request.item_refund_amount::text ||
        ' zimeongezwa kwenye SELBU Wallet yako. Reference: ' || v_request.request_reference,
      'order_update'
    ),
    (
      (SELECT seller_id FROM public.order_items WHERE id = v_request.order_item_id),
      v_request.order_id, v_request.order_item_id,
      'Bidhaa imewekewa refund',
      CASE WHEN v_request.recovery_required
        THEN 'Refund imekamilika kwenye SELBU Wallet. Bidhaa ilikuwa imesafirishwa; tafadhali ratibu kurejeshwa/kuzuiwa kwa mzigo.'
        ELSE 'Refund imekamilika kwenye SELBU Wallet. Bidhaa imerudishwa kwenye stock ikiwa haikuwa imesafirishwa.'
      END,
      'order_update'
    );

    v_processed := v_processed + 1;
  END LOOP;

  RETURN v_processed;
END;
$$;


ALTER FUNCTION "public"."process_due_order_item_refund_requests"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_product_inventory_movement"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.stock, 0) > 0 THEN
      INSERT INTO public.product_inventory_movements (
        product_id, seller_id, actor_id, product_name, movement_type,
        quantity_change, stock_before, stock_after
      )
      VALUES (
        NEW.id, NEW.seller_id, auth.uid(), COALESCE(NEW.name, 'Bidhaa'),
        'initial_stock', NEW.stock, 0, NEW.stock
      );
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.stock IS DISTINCT FROM OLD.stock THEN
    INSERT INTO public.product_inventory_movements (
      product_id, seller_id, actor_id, product_name, movement_type,
      quantity_change, stock_before, stock_after
    )
    VALUES (
      NEW.id,
      NEW.seller_id,
      auth.uid(),
      COALESCE(NEW.name, OLD.name, 'Bidhaa'),
      CASE
        WHEN NEW.stock > OLD.stock THEN 'stock_increase'
        ELSE 'stock_decrease'
      END,
      NEW.stock - OLD.stock,
      OLD.stock,
      NEW.stock
    );
  END IF;

  IF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN
    INSERT INTO public.product_inventory_movements (
      product_id, seller_id, actor_id, product_name, movement_type,
      quantity_change, stock_before, stock_after
    )
    VALUES (
      NEW.id, NEW.seller_id, auth.uid(), COALESCE(NEW.name, OLD.name, 'Bidhaa'),
      'product_archived', 0, NEW.stock, NEW.stock
    );
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."record_product_inventory_movement"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_verified_marketplace_payment"("p_order_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_order record;
  v_user record;
  v_transaction_id uuid;
  v_receipt_id uuid;
  v_existing_payment record;
  v_receipt_number text;
  v_items jsonb;
BEGIN
  IF p_order_id IS NULL
     OR NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_payment_method), '') IS NULL
     OR NULLIF(trim(p_provider_transaction_reference), '') IS NULL
     OR p_amount IS NULL OR p_amount <= 0
     OR p_verified_at IS NULL THEN
    RAISE EXCEPTION 'Verified payment details are incomplete.';
  END IF;

  SELECT id, buyer_id, order_number, status, total_amount, delivery_phone
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found.'; END IF;

  SELECT id, order_id, amount
  INTO v_existing_payment
  FROM public.marketplace_payment_transactions
  WHERE provider_transaction_reference = trim(p_provider_transaction_reference);

  IF FOUND THEN
    IF v_existing_payment.order_id <> p_order_id
       OR round(v_existing_payment.amount, 2) <> round(p_amount, 2) THEN
      RAISE EXCEPTION 'Provider transaction reference is already linked to a different payment.';
    END IF;
    v_transaction_id := v_existing_payment.id;
    SELECT id INTO v_receipt_id
    FROM public.marketplace_payment_receipts
    WHERE payment_transaction_id = v_transaction_id;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true,
      'payment_transaction_id', v_transaction_id,
      'receipt_id', v_receipt_id
    );
  END IF;

  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending orders can be paid.';
  END IF;

  IF round(p_amount, 2) <> round(v_order.total_amount, 2) THEN
    RAISE EXCEPTION 'Verified payment amount does not match order total.';
  END IF;

  INSERT INTO public.marketplace_payment_transactions (
    order_id, buyer_id, provider_name, payment_method,
    provider_transaction_reference, amount, verified_at
  )
  VALUES (
    v_order.id, v_order.buyer_id, trim(p_provider_name), trim(p_payment_method),
    trim(p_provider_transaction_reference), p_amount, p_verified_at
  )
  RETURNING id INTO v_transaction_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_name', oi.product_name,
    'quantity', oi.quantity,
    'unit_price', oi.unit_price,
    'gross_amount', oi.gross_amount,
    'commission_amount', oi.commission_amount,
    'seller_amount', oi.seller_amount,
    'seller_id', oi.seller_id
  ) ORDER BY oi.created_at), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  SELECT raw_user_meta_data, email
  INTO v_user
  FROM auth.users
  WHERE id = v_order.buyer_id;

  v_receipt_number := 'SLB-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') ||
    '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  INSERT INTO public.marketplace_payment_receipts (
    receipt_number, payment_transaction_id, order_id, buyer_id,
    buyer_name, buyer_email, buyer_phone_masked, order_number,
    provider_name, payment_method, provider_transaction_reference,
    amount_paid, paid_at, items_snapshot
  )
  VALUES (
    v_receipt_number, v_transaction_id, v_order.id, v_order.buyer_id,
    COALESCE(v_user.raw_user_meta_data->>'full_name', v_user.raw_user_meta_data->>'name'),
    v_user.email,
    CASE WHEN v_order.delivery_phone IS NULL OR length(regexp_replace(v_order.delivery_phone, '[^0-9]', '', 'g')) < 4
      THEN NULL
      ELSE '••••' || right(regexp_replace(v_order.delivery_phone, '[^0-9]', '', 'g'), 4)
    END,
    v_order.order_number, trim(p_provider_name), trim(p_payment_method),
    trim(p_provider_transaction_reference), p_amount, p_verified_at, v_items
  )
  RETURNING id INTO v_receipt_id;

  UPDATE public.orders
  SET status = 'paid', payment_expires_at = NULL, updated_at = now()
  WHERE id = v_order.id AND status = 'pending';

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false,
    'payment_transaction_id', v_transaction_id,
    'receipt_id', v_receipt_id,
    'receipt_number', v_receipt_number
  );
END;
$$;


ALTER FUNCTION "public"."record_verified_marketplace_payment"("p_order_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_verified_marketplace_refund"("p_payment_transaction_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_payment record;
  v_existing record;
  v_refund_id uuid;
  v_total_refunded numeric(14,2);
BEGIN
  IF NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_provider_refund_reference), '') IS NULL
     OR p_amount IS NULL OR p_amount <= 0 OR p_verified_at IS NULL THEN
    RAISE EXCEPTION 'Verified refund details are incomplete.';
  END IF;

  SELECT id, order_id, buyer_id, provider_name, amount, currency
  INTO v_payment
  FROM public.marketplace_payment_transactions
  WHERE id = p_payment_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original payment not found.';
  END IF;

  SELECT id, payment_transaction_id, amount
  INTO v_existing
  FROM public.marketplace_refund_transactions
  WHERE provider_refund_reference = trim(p_provider_refund_reference);

  IF FOUND THEN
    IF v_existing.payment_transaction_id <> v_payment.id
       OR round(v_existing.amount, 2) <> round(p_amount, 2) THEN
      RAISE EXCEPTION 'Provider refund reference already belongs to a different refund.';
    END IF;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true, 'refund_id', v_existing.id
    );
  END IF;

  SELECT
    COALESCE((SELECT sum(rt.amount)
      FROM public.marketplace_refund_transactions rt
      WHERE rt.payment_transaction_id = v_payment.id), 0)
    +
    COALESCE((SELECT sum(wt.amount)
      FROM public.selbu_wallet_transactions wt
      WHERE wt.payment_transaction_id = v_payment.id), 0)
  INTO v_total_refunded;

  IF v_total_refunded + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund exceeds the remaining verified amount paid after wallet and provider refunds.';
  END IF;

  INSERT INTO public.marketplace_refund_transactions (
    payment_transaction_id, order_id, buyer_id, provider_name,
    provider_refund_reference, amount, currency, verified_at
  )
  VALUES (
    v_payment.id, v_payment.order_id, v_payment.buyer_id, trim(p_provider_name),
    trim(p_provider_refund_reference), p_amount, v_payment.currency, p_verified_at
  )
  RETURNING id INTO v_refund_id;

  SELECT
    COALESCE((SELECT sum(rt.amount)
      FROM public.marketplace_refund_transactions rt
      WHERE rt.payment_transaction_id = v_payment.id), 0)
    +
    COALESCE((SELECT sum(wt.amount)
      FROM public.selbu_wallet_transactions wt
      WHERE wt.payment_transaction_id = v_payment.id), 0)
  INTO v_total_refunded;

  IF v_total_refunded = v_payment.amount THEN
    UPDATE public.orders
    SET status = 'refunded', updated_at = now()
    WHERE id = v_payment.order_id
      AND status IN ('paid', 'processing', 'shipped', 'delivered', 'cancelled');

    IF FOUND THEN
      UPDATE public.products p
      SET stock = p.stock + oi.quantity
      FROM public.order_items oi
      WHERE oi.order_id = v_payment.order_id
        AND oi.product_id = p.id
        AND oi.status IN ('pending', 'processing');

      WITH items_to_update AS (
        SELECT id, status AS old_status
        FROM public.order_items
        WHERE order_id = v_payment.order_id
          AND status IN ('pending', 'processing', 'shipped', 'delivered')
      ),
      updated_items AS (
        UPDATE public.order_items oi
        SET status = 'refunded'
        FROM items_to_update pending
        WHERE oi.id = pending.id
        RETURNING oi.id, pending.old_status
      )
      INSERT INTO public.order_status_history (
        order_item_id, old_status, new_status, changed_by, note
      )
      SELECT id, old_status, 'refunded', NULL,
        'Refund kamili imethibitishwa. Provider reference: ' || trim(p_provider_refund_reference)
      FROM updated_items;
    END IF;

    WITH requests_to_update AS (
      SELECT id, request_status AS old_status
      FROM public.order_cancellation_requests
      WHERE order_id = v_payment.order_id
        AND request_status IN (
          'auto_approved_refund_pending', 'under_review',
          'approved_refund_pending', 'refund_processing', 'return_refund_required'
        )
    ),
    updated_requests AS (
      UPDATE public.order_cancellation_requests cr
      SET request_status = 'refunded', updated_at = now()
      FROM requests_to_update pending
      WHERE cr.id = pending.id
      RETURNING cr.id, pending.old_status
    )
    INSERT INTO public.order_cancellation_request_history (
      request_id, actor_id, old_status, new_status, note
    )
    SELECT id, NULL, old_status, 'refunded',
      'Refund imethibitishwa na provider. Reference: ' || trim(p_provider_refund_reference)
    FROM updated_requests;

    INSERT INTO public.notifications (user_id, order_id, title, message, type)
    VALUES (
      v_payment.buyer_id, v_payment.order_id,
      'Refund imethibitishwa',
      'Refund kamili ya oda imethibitishwa. Jumla iliyorejeshwa kupitia njia zote: TSh ' || v_total_refunded::text || '.',
      'order_update'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'refund_id', v_refund_id,
    'total_refunded', v_total_refunded,
    'original_payment_amount', v_payment.amount,
    'fully_refunded', v_total_refunded = v_payment.amount
  );
END;
$$;


ALTER FUNCTION "public"."record_verified_marketplace_refund"("p_payment_transaction_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_verified_order_item_mobile_money_refund"("p_refund_request_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_request record;
  v_payment record;
  v_request_item_id uuid;
  v_existing record;
  v_refund_id uuid;
  v_total_refunded numeric(14,2);
  v_old_item_status text;
  v_total_items integer;
  v_resolved_items integer;
  v_delivered_items integer;
BEGIN
  IF NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_provider_refund_reference), '') IS NULL
     OR p_amount IS NULL OR p_amount <= 0 OR p_verified_at IS NULL THEN
    RAISE EXCEPTION 'Verified Mobile Money refund details are incomplete.';
  END IF;

  SELECT order_item_id
  INTO v_request_item_id
  FROM public.order_item_refund_requests
  WHERE id = p_refund_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item refund request not found.';
  END IF;

  -- Match the item-first lock order used by buyer receipt confirmation and the
  -- countdown worker, avoiding a request/payment/item lock inversion.
  SELECT status
  INTO v_old_item_status
  FROM public.order_items
  WHERE id = v_request_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Refund item no longer exists.';
  END IF;

  SELECT *
  INTO v_request
  FROM public.order_item_refund_requests
  WHERE id = p_refund_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.order_item_id <> v_request_item_id THEN
    RAISE EXCEPTION 'Item refund request changed while being processed.';
  END IF;

  SELECT id, order_id, buyer_id, amount, currency
  INTO v_payment
  FROM public.marketplace_payment_transactions
  WHERE id = v_request.payment_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original verified payment not found.';
  END IF;

  SELECT id, payment_transaction_id, amount
  INTO v_existing
  FROM public.marketplace_refund_transactions
  WHERE provider_refund_reference = trim(p_provider_refund_reference);

  IF FOUND THEN
    IF v_existing.payment_transaction_id <> v_payment.id
       OR round(v_existing.amount, 2) <> round(p_amount, 2) THEN
      RAISE EXCEPTION 'Provider refund reference already belongs to a different refund.';
    END IF;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true, 'refund_id', v_existing.id
    );
  END IF;

  IF v_request.request_status <> 'mobile_money_pending_provider'
     OR v_request.refund_method <> 'mobile_money' THEN
    RAISE EXCEPTION 'This request is not waiting for a Mobile Money provider refund.';
  END IF;

  IF round(p_amount, 2) <> round(v_request.item_refund_amount, 2) THEN
    RAISE EXCEPTION 'Provider refund amount does not match the approved item refund amount.';
  END IF;

  SELECT
    COALESCE((SELECT sum(rt.amount)
      FROM public.marketplace_refund_transactions rt
      WHERE rt.payment_transaction_id = v_payment.id), 0)
    +
    COALESCE((SELECT sum(wt.amount)
      FROM public.selbu_wallet_transactions wt
      WHERE wt.payment_transaction_id = v_payment.id), 0)
  INTO v_total_refunded;

  IF v_total_refunded + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund exceeds the remaining verified payment amount.';
  END IF;

  INSERT INTO public.marketplace_refund_transactions (
    payment_transaction_id, order_id, order_item_id, buyer_id,
    provider_name, provider_refund_reference, amount, currency, verified_at
  )
  VALUES (
    v_payment.id, v_request.order_id, v_request.order_item_id, v_request.buyer_id,
    trim(p_provider_name), trim(p_provider_refund_reference),
    p_amount, v_payment.currency, p_verified_at
  )
  RETURNING id INTO v_refund_id;

  IF v_old_item_status IN ('pending', 'processing') THEN
    UPDATE public.products p
    SET stock = p.stock + oi.quantity
    FROM public.order_items oi
    WHERE oi.id = v_request.order_item_id
      AND oi.product_id = p.id;
  END IF;

  IF v_old_item_status IN ('pending', 'processing', 'shipped') THEN
    UPDATE public.order_items
    SET status = 'refunded'
    WHERE id = v_request.order_item_id
      AND status = v_old_item_status;

    INSERT INTO public.order_status_history (
      order_item_id, old_status, new_status, changed_by, note
    )
    VALUES (
      v_request.order_item_id, v_old_item_status, 'refunded', NULL,
      'Mobile Money refund imethibitishwa na provider. Reference: ' || trim(p_provider_refund_reference)
    );
  END IF;

  UPDATE public.order_item_refund_requests
  SET request_status = 'mobile_money_refunded',
      processed_at = p_verified_at,
      updated_at = now()
  WHERE id = v_request.id;

  INSERT INTO public.order_item_refund_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    v_request.id, NULL, 'mobile_money_pending_provider', 'mobile_money_refunded',
    'Provider amethibitisha refund ya TSh ' || p_amount::text ||
      '. Reference: ' || trim(p_provider_refund_reference)
  );

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE status IN ('delivered', 'cancelled', 'refunded'))::integer,
    COUNT(*) FILTER (WHERE status = 'delivered')::integer
  INTO v_total_items, v_resolved_items, v_delivered_items
  FROM public.order_items
  WHERE order_id = v_request.order_id;

  IF v_total_items > 0 AND v_resolved_items = v_total_items THEN
    UPDATE public.orders
    SET status = CASE WHEN v_delivered_items > 0 THEN 'delivered' ELSE 'refunded' END,
        updated_at = now()
    WHERE id = v_request.order_id
      AND status IN ('paid', 'processing', 'shipped', 'delivered');
  END IF;

  INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
  VALUES
  (
    v_request.buyer_id, v_request.order_id, v_request.order_item_id,
    'Mobile Money refund imethibitishwa',
    'Provider amethibitisha refund ya TSh ' || p_amount::text ||
      '. Reference: ' || trim(p_provider_refund_reference),
    'order_update'
  ),
  (
    (SELECT seller_id FROM public.order_items WHERE id = v_request.order_item_id),
    v_request.order_id, v_request.order_item_id,
    'Refund ya bidhaa imethibitishwa',
    CASE WHEN v_request.recovery_required
      THEN 'Mobile Money refund imethibitishwa. Bidhaa ilikuwa safarini; tafadhali ratibu kurejeshwa/kuzuiwa kwa mzigo.'
      ELSE 'Mobile Money refund imethibitishwa kwa bidhaa hii.'
    END,
    'order_update'
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'refund_id', v_refund_id,
    'request_id', v_request.id,
    'request_status', 'mobile_money_refunded',
    'refund_executed', true
  );
END;
$$;


ALTER FUNCTION "public"."record_verified_order_item_mobile_money_refund"("p_refund_request_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_verified_premium_payment"("p_seller_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_subscription public.premium_subscriptions%ROWTYPE;
  v_existing public.premium_subscription_payments%ROWTYPE;
  v_payment_id uuid;
  v_old_status text;
  v_start timestamptz;
  v_base_expiry timestamptz;
  v_expiry timestamptz;
  v_event text;
BEGIN
  -- EXECUTE is granted only to service_role; provider signature/status verification
  -- must happen in the trusted server adapter before this function is called.
  IF p_seller_id IS NULL
     OR NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_payment_method), '') IS NULL
     OR NULLIF(trim(p_provider_transaction_reference), '') IS NULL
     OR p_amount IS NULL OR round(p_amount, 2) <> 75000
     OR p_verified_at IS NULL OR p_verified_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Verified Premium payment details are invalid. Expected exactly TZS 75,000.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = p_seller_id AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Only an approved seller may activate Premium.';
  END IF;

  -- Serialize payments per seller before checking the provider reference.
  -- This makes concurrent duplicate callbacks idempotent instead of racing
  -- into the unique provider-reference constraint.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_seller_id::text, 0));

  SELECT * INTO v_existing
  FROM public.premium_subscription_payments
  WHERE provider_transaction_reference = trim(p_provider_transaction_reference)
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.seller_id <> p_seller_id
       OR v_existing.amount <> 75000
       OR v_existing.currency <> 'TZS'
       OR v_existing.payment_status <> 'verified' THEN
      RAISE EXCEPTION 'Provider reference is already associated with a different or invalid payment.';
    END IF;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true,
      'payment_id', v_existing.id,
      'subscription_id', v_existing.subscription_id
    );
  END IF;

  SELECT * INTO v_subscription
  FROM public.premium_subscriptions
  WHERE seller_id = p_seller_id
  FOR UPDATE;

  IF FOUND AND v_subscription.status = 'suspended' THEN
    RAISE EXCEPTION 'This Premium membership is suspended and requires administrator review.';
  END IF;

  v_old_status := CASE WHEN v_subscription.id IS NULL THEN NULL ELSE v_subscription.status END;

  IF v_subscription.id IS NOT NULL
     AND v_subscription.status = 'active'
     AND v_subscription.expires_at > p_verified_at THEN
    v_start := v_subscription.starts_at;
    v_base_expiry := v_subscription.expires_at;
    v_event := 'renewed';
  ELSE
    v_start := p_verified_at;
    v_base_expiry := p_verified_at;
    v_event := 'activated';
  END IF;
  v_expiry := v_base_expiry + interval '30 days';

  IF v_subscription.id IS NULL THEN
    INSERT INTO public.premium_subscriptions (
      seller_id, status, starts_at, expires_at, updated_at
    )
    VALUES (p_seller_id, 'active', v_start, v_expiry, now())
    RETURNING * INTO v_subscription;
  ELSE
    UPDATE public.premium_subscriptions
    SET status = 'active',
        amount = 75000,
        currency = 'TZS',
        billing_period_days = 30,
        starts_at = v_start,
        expires_at = v_expiry,
        auto_renew = false,
        updated_at = now()
    WHERE id = v_subscription.id
    RETURNING * INTO v_subscription;
  END IF;

  INSERT INTO public.premium_subscription_payments (
    subscription_id, seller_id, provider_name, payment_method,
    provider_transaction_reference, amount, currency, payment_status, verified_at
  )
  VALUES (
    v_subscription.id, p_seller_id, trim(p_provider_name), trim(p_payment_method),
    trim(p_provider_transaction_reference), 75000, 'TZS', 'verified', p_verified_at
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status,
    payment_id, note
  )
  VALUES
    (v_subscription.id, p_seller_id, 'payment_verified', v_old_status, 'active',
      v_payment_id, 'Verified TZS 75,000 provider payment.'),
    (v_subscription.id, p_seller_id, v_event, v_old_status, 'active',
      v_payment_id, 'Premium period set to 30 days; manual renewal only.');

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false,
    'subscription_id', v_subscription.id,
    'payment_id', v_payment_id,
    'status', v_subscription.status,
    'starts_at', v_subscription.starts_at,
    'expires_at', v_subscription.expires_at,
    'billing_period_days', 30
  );
END;
$$;


ALTER FUNCTION "public"."record_verified_premium_payment"("p_seller_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_payout_hold_after_eligibility_insert"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM public.refresh_seller_payout_holds(NEW.order_id, NEW.order_item_id);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."refresh_payout_hold_after_eligibility_insert"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_payout_holds_from_cancellation_request"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM public.refresh_seller_payout_holds(NEW.order_id, NULL);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."refresh_payout_holds_from_cancellation_request"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_payout_holds_from_item_refund_request"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM public.refresh_seller_payout_holds(NEW.order_id, NEW.order_item_id);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."refresh_payout_holds_from_item_refund_request"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_payout_holds_from_verified_refund"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM public.refresh_seller_payout_holds(NEW.order_id, NEW.order_item_id);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."refresh_payout_holds_from_verified_refund"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_seller_payout_holds"("p_order_id" "uuid", "p_order_item_id" "uuid" DEFAULT NULL::"uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_changed integer := 0;
BEGIN
  UPDATE public.seller_payout_eligibility pe
  SET
    eligibility_status = CASE
      WHEN EXISTS (
        SELECT 1
        FROM public.order_cancellation_requests cr
        WHERE cr.order_id = pe.order_id
          AND (cr.order_item_id IS NULL OR cr.order_item_id = pe.order_item_id)
          AND cr.request_status IN (
            'auto_approved_refund_pending', 'under_review',
            'return_refund_required', 'approved_refund_pending',
            'refund_processing', 'refunded'
          )
      ) OR EXISTS (
        SELECT 1
        FROM public.order_item_refund_requests rr
        WHERE rr.order_id = pe.order_id
          AND rr.order_item_id = pe.order_item_id
          AND rr.request_status IN (
            'countdown_active', 'return_review_required',
            'mobile_money_pending_provider', 'wallet_credited',
            'mobile_money_refunded'
          )
      ) THEN 'on_hold'
      WHEN pe.eligibility_status = 'on_hold' THEN 'awaiting_financial_review'
      ELSE pe.eligibility_status
    END,
    hold_reason = CASE
      WHEN EXISTS (
        SELECT 1
        FROM public.order_item_refund_requests rr
        WHERE rr.order_id = pe.order_id
          AND rr.order_item_id = pe.order_item_id
          AND rr.request_status IN (
            'countdown_active', 'return_review_required',
            'mobile_money_pending_provider', 'wallet_credited',
            'mobile_money_refunded'
          )
      ) THEN 'Kuna ombi la refund la bidhaa hii au refund imesharekodiwa.'
      WHEN EXISTS (
        SELECT 1
        FROM public.order_cancellation_requests cr
        WHERE cr.order_id = pe.order_id
          AND (cr.order_item_id IS NULL OR cr.order_item_id = pe.order_item_id)
          AND cr.request_status IN (
            'auto_approved_refund_pending', 'under_review',
            'return_refund_required', 'approved_refund_pending',
            'refund_processing', 'refunded'
          )
      ) THEN 'Kuna ombi la cancellation, return au refund linalosubiri utatuzi.'
      WHEN pe.eligibility_status = 'on_hold' THEN NULL
      ELSE pe.hold_reason
    END,
    evaluated_at = now()
  WHERE pe.order_id = p_order_id
    AND (p_order_item_id IS NULL OR pe.order_item_id = p_order_item_id)
    AND pe.eligibility_status IN (
      'awaiting_financial_review', 'on_hold', 'eligible', 'queued'
    );

  GET DIAGNOSTICS v_changed = ROW_COUNT;
  RETURN v_changed;
END;
$$;


ALTER FUNCTION "public"."refresh_seller_payout_holds"("p_order_id" "uuid", "p_order_item_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."request_service_booking_refund_v1"("p_booking_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.service_bookings
  SET status = 'disputed', refund_requested_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = p_booking_id AND buyer_id = auth.uid() AND payment_status = 'paid'
    AND buyer_received_at IS NULL AND status IN ('paid','in_progress');
  RETURN FOUND;
END;
$$;


ALTER FUNCTION "public"."request_service_booking_refund_v1"("p_booking_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."request_service_booking_v1"("p_service_id" "uuid", "p_scheduled_at" timestamp with time zone, "p_buyer_phone" "text", "p_buyer_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_buyer uuid := auth.uid();
  v_service record;
  v_booking_id uuid;
BEGIN
  IF v_buyer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  IF p_scheduled_at IS NULL OR p_scheduled_at <= pg_catalog.now() THEN
    RAISE EXCEPTION 'Choose a future booking date and time' USING ERRCODE = '22023';
  END IF;
  IF p_buyer_phone IS NULL OR length(btrim(p_buyer_phone)) < 7 OR length(btrim(p_buyer_phone)) > 40 THEN
    RAISE EXCEPTION 'A valid contact phone is required' USING ERRCODE = '22023';
  END IF;
  SELECT s.* INTO v_service
  FROM public.marketplace_services s
  WHERE s.id = p_service_id AND s.status = 'approved' AND s.is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Service is unavailable' USING ERRCODE = 'P0002'; END IF;
  IF v_service.provider_id = v_buyer THEN RAISE EXCEPTION 'You cannot book your own service' USING ERRCODE = '42501'; END IF;
  -- Serialize booking requests for this provider, then reject overlapping active appointments.
  PERFORM 1 FROM auth.users WHERE id = v_service.provider_id FOR UPDATE;
  IF EXISTS (
    SELECT 1
    FROM public.service_bookings b
    JOIN public.marketplace_services existing_service ON existing_service.id = b.service_id
    WHERE b.provider_id = v_service.provider_id
      AND b.status IN ('pending_provider_approval','awaiting_payment','paid','in_progress')
      AND b.scheduled_at < p_scheduled_at + pg_catalog.make_interval(mins => v_service.duration_minutes)
      AND b.scheduled_at + pg_catalog.make_interval(mins => existing_service.duration_minutes) > p_scheduled_at
  ) THEN
    RAISE EXCEPTION 'The selected time overlaps another active booking' USING ERRCODE = '23P01';
  END IF;
  INSERT INTO public.service_bookings (
    service_id, buyer_id, provider_id, scheduled_at, buyer_notes,
    service_price_snapshot, advance_amount_snapshot
  ) VALUES (
    v_service.id, v_buyer, v_service.provider_id, p_scheduled_at,
    nullif(btrim(coalesce(p_buyer_notes, '')), ''), v_service.price, v_service.advance_amount
  ) RETURNING id INTO v_booking_id;
  INSERT INTO public.service_booking_private(booking_id, buyer_id, provider_id, buyer_phone)
  VALUES (v_booking_id, v_buyer, v_service.provider_id, btrim(p_buyer_phone));
  RETURN v_booking_id;
END;
$$;


ALTER FUNCTION "public"."request_service_booking_v1"("p_service_id" "uuid", "p_scheduled_at" timestamp with time zone, "p_buyer_phone" "text", "p_buyer_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."respond_service_booking_v1"("p_booking_id" "uuid", "p_approve" boolean) RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_provider uuid := auth.uid();
  v_status text;
BEGIN
  IF v_provider IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  UPDATE public.service_bookings
  SET status = CASE WHEN p_approve THEN 'awaiting_payment' ELSE 'cancelled' END,
      payment_status = CASE WHEN p_approve THEN 'pending' ELSE 'unpaid' END,
      provider_approved_at = CASE WHEN p_approve THEN pg_catalog.now() ELSE provider_approved_at END,
      updated_at = pg_catalog.now()
  WHERE id = p_booking_id AND provider_id = v_provider AND status = 'pending_provider_approval'
    AND EXISTS (SELECT 1 FROM public.marketplace_services s WHERE s.id = service_bookings.service_id AND s.status = 'approved' AND s.is_active = true)
  RETURNING status INTO v_status;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Booking not found or no longer awaiting approval' USING ERRCODE = 'P0002'; END IF;
  RETURN v_status;
END;
$$;


ALTER FUNCTION "public"."respond_service_booking_v1"("p_booking_id" "uuid", "p_approve" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rls_auto_enable"() RETURNS "event_trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."rls_auto_enable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_seller_payment_method"("p_method_type" "text", "p_provider" "text", "p_account_number" "text", "p_account_holder_name" "text") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ SELECT private.save_seller_payment_method(
  p_method_type, p_provider, p_account_number, p_account_holder_name
); $$;


ALTER FUNCTION "public"."save_seller_payment_method"("p_method_type" "text", "p_provider" "text", "p_account_number" "text", "p_account_holder_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."search_selbu_marketplace_products"("p_category" "text" DEFAULT NULL::"text", "p_search" "text" DEFAULT NULL::"text", "p_min_customer_price" numeric DEFAULT NULL::numeric, "p_max_customer_price" numeric DEFAULT NULL::numeric, "p_sort" "text" DEFAULT 'newest'::"text", "p_offset" integer DEFAULT 0, "p_limit" integer DEFAULT 24) RETURNS TABLE("id" bigint, "name" "text", "description" "text", "price" numeric, "category" "text", "image_url" "text", "stock" integer, "created_at" timestamp with time zone, "offer_price" numeric, "original_price" numeric, "customer_price" numeric, "original_customer_price" numeric, "total_count" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_sort NOT IN ('newest', 'price_asc', 'price_desc')
     OR p_offset < 0 OR p_offset > 1000000
     OR p_limit < 1 OR p_limit > 100
     OR (p_min_customer_price IS NOT NULL AND p_min_customer_price < 0)
     OR (p_max_customer_price IS NOT NULL AND p_max_customer_price < 0)
     OR (p_min_customer_price IS NOT NULL AND p_max_customer_price IS NOT NULL
         AND p_min_customer_price > p_max_customer_price)
     OR pg_catalog.length(coalesce(p_search, '')) > 80 THEN
    RAISE EXCEPTION 'Invalid marketplace search filters' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH visible_products AS (
    SELECT
      p.id, p.name, p.description, p.price::numeric AS price,
      p.category, p.image_url, p.stock, p.created_at,
      CASE WHEN offer.offer_price IS NOT NULL THEN offer.offer_price ELSE p.price END::numeric AS effective_price,
      CASE WHEN offer.offer_price IS NOT NULL THEN offer.offer_price ELSE NULL END::numeric AS offer_price,
      CASE WHEN offer.offer_price IS NOT NULL THEN p.price ELSE NULL END::numeric AS original_price
    FROM public.products p
    LEFT JOIN LATERAL (
      SELECT o.offer_price
      FROM public.product_price_offers o
      WHERE o.product_id = p.id
        AND o.seller_id = p.seller_id
        AND o.is_active = true
        AND o.starts_at <= pg_catalog.now()
        AND (o.ends_at IS NULL OR o.ends_at > pg_catalog.now())
        AND o.original_price = p.price
        AND o.offer_price > 0
        AND o.offer_price < p.price
      ORDER BY o.starts_at DESC, o.created_at DESC
      LIMIT 1
    ) offer ON true
    WHERE p.is_active = true
      AND p.status = 'active'
      AND p.moderation_status = 'approved'
      AND p.stock > 0
      AND p.archived_at IS NULL
  ),
  priced_products AS (
    SELECT
      vp.*,
      pg_catalog.round(vp.effective_price + pg_catalog.round(vp.effective_price * current_tier.commission_rate / 100, 2), 2) AS customer_price,
      CASE WHEN vp.offer_price IS NOT NULL
        THEN pg_catalog.round(vp.price + pg_catalog.round(vp.price * original_tier.commission_rate / 100, 2), 2)
        ELSE NULL
      END AS original_customer_price
    FROM visible_products vp
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR vp.effective_price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR vp.effective_price <= t.max_price_inclusive)
    ) current_tier
    LEFT JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR vp.price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR vp.price <= t.max_price_inclusive)
    ) original_tier ON true
    WHERE current_tier.tier_count = 1
      AND (vp.offer_price IS NULL OR original_tier.tier_count = 1)
  ),
  filtered AS (
    SELECT * FROM priced_products pp
    WHERE (nullif(pg_catalog.btrim(coalesce(p_category, '')), '') IS NULL OR pp.category = pg_catalog.btrim(p_category))
      AND (nullif(pg_catalog.btrim(coalesce(p_search, '')), '') IS NULL
        OR pp.name ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.description, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.category, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%')
      AND (p_min_customer_price IS NULL OR pp.customer_price >= p_min_customer_price)
      AND (p_max_customer_price IS NULL OR pp.customer_price <= p_max_customer_price)
  )
  SELECT
    f.id, f.name, f.description, f.price, f.category, f.image_url, f.stock, f.created_at,
    f.offer_price, f.original_price, f.customer_price, f.original_customer_price,
    count(*) OVER () AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort = 'price_asc' THEN f.customer_price END ASC NULLS LAST,
    CASE WHEN p_sort = 'price_desc' THEN f.customer_price END DESC NULLS LAST,
    f.created_at DESC, f.id DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;


ALTER FUNCTION "public"."search_selbu_marketplace_products"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_selbu_marketplace_products"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) IS 'Public marketplace search with database-authoritative active offers, commission tiers, customer price filters and sorting.';



CREATE OR REPLACE FUNCTION "public"."search_selbu_marketplace_products_v2"("p_category" "text" DEFAULT NULL::"text", "p_search" "text" DEFAULT NULL::"text", "p_min_customer_price" numeric DEFAULT NULL::numeric, "p_max_customer_price" numeric DEFAULT NULL::numeric, "p_sort" "text" DEFAULT 'newest'::"text", "p_offset" integer DEFAULT 0, "p_limit" integer DEFAULT 24) RETURNS TABLE("id" bigint, "name" "text", "description" "text", "price" numeric, "category" "text", "image_url" "text", "stock" integer, "quantity_unit" "text", "created_at" timestamp with time zone, "offer_price" numeric, "original_price" numeric, "customer_price" numeric, "original_customer_price" numeric, "total_count" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_sort NOT IN ('newest', 'price_asc', 'price_desc')
     OR p_offset < 0 OR p_offset > 1000000
     OR p_limit < 1 OR p_limit > 100
     OR (p_min_customer_price IS NOT NULL AND p_min_customer_price < 0)
     OR (p_max_customer_price IS NOT NULL AND p_max_customer_price < 0)
     OR (p_min_customer_price IS NOT NULL AND p_max_customer_price IS NOT NULL
         AND p_min_customer_price > p_max_customer_price)
     OR pg_catalog.length(coalesce(p_search, '')) > 80 THEN
    RAISE EXCEPTION 'Invalid marketplace search filters' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH visible_products AS (
    SELECT
      p.id, p.name, p.description, p.price::numeric AS price,
      p.category, p.image_url, p.stock, p.quantity_unit, p.created_at,
      CASE WHEN offer.offer_price IS NOT NULL THEN offer.offer_price ELSE p.price END::numeric AS effective_price,
      CASE WHEN offer.offer_price IS NOT NULL THEN offer.offer_price ELSE NULL END::numeric AS offer_price,
      CASE WHEN offer.offer_price IS NOT NULL THEN p.price ELSE NULL END::numeric AS original_price
    FROM public.products p
    LEFT JOIN LATERAL (
      SELECT o.offer_price
      FROM public.product_price_offers o
      WHERE o.product_id = p.id
        AND o.seller_id = p.seller_id
        AND o.is_active = true
        AND o.starts_at <= pg_catalog.now()
        AND (o.ends_at IS NULL OR o.ends_at > pg_catalog.now())
        AND o.original_price = p.price
        AND o.offer_price > 0
        AND o.offer_price < p.price
      ORDER BY o.starts_at DESC, o.created_at DESC
      LIMIT 1
    ) offer ON true
    WHERE p.is_active = true
      AND p.status = 'active'
      AND p.moderation_status = 'approved'
      AND p.stock > 0
      AND p.archived_at IS NULL
  ),
  priced_products AS (
    SELECT
      vp.*,
      pg_catalog.round(vp.effective_price + pg_catalog.round(vp.effective_price * current_tier.commission_rate / 100, 2), 2) AS customer_price,
      CASE WHEN vp.offer_price IS NOT NULL
        THEN pg_catalog.round(vp.price + pg_catalog.round(vp.price * original_tier.commission_rate / 100, 2), 2)
        ELSE NULL
      END AS original_customer_price
    FROM visible_products vp
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR vp.effective_price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR vp.effective_price <= t.max_price_inclusive)
    ) current_tier
    LEFT JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR vp.price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR vp.price <= t.max_price_inclusive)
    ) original_tier ON true
    WHERE current_tier.tier_count = 1
      AND (vp.offer_price IS NULL OR original_tier.tier_count = 1)
  ),
  filtered AS (
    SELECT * FROM priced_products pp
    WHERE (nullif(pg_catalog.btrim(coalesce(p_category, '')), '') IS NULL OR pp.category = pg_catalog.btrim(p_category))
      AND (nullif(pg_catalog.btrim(coalesce(p_search, '')), '') IS NULL
        OR pp.name ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.description, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.category, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%')
      AND (p_min_customer_price IS NULL OR pp.customer_price >= p_min_customer_price)
      AND (p_max_customer_price IS NULL OR pp.customer_price <= p_max_customer_price)
  )
  SELECT
    f.id, f.name, f.description, f.price, f.category, f.image_url, f.stock, f.quantity_unit, f.created_at,
    f.offer_price, f.original_price, f.customer_price, f.original_customer_price,
    count(*) OVER () AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort = 'price_asc' THEN f.customer_price END ASC NULLS LAST,
    CASE WHEN p_sort = 'price_desc' THEN f.customer_price END DESC NULLS LAST,
    f.created_at DESC, f.id DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;


ALTER FUNCTION "public"."search_selbu_marketplace_products_v2"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_ai_rate_limit_v1"("p_limit" integer DEFAULT 15, "p_window_seconds" integer DEFAULT 60) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor text := coalesce(auth.uid()::text, 'anonymous');
  v_key text;
  v_count integer;
  v_started timestamptz;
BEGIN
  IF p_limit < 1 OR p_limit > 100 OR p_window_seconds < 1 OR p_window_seconds > 3600 THEN
    RAISE EXCEPTION 'Invalid AI rate-limit settings' USING ERRCODE = '22023';
  END IF;

  v_key := pg_catalog.md5(v_actor);
  INSERT INTO public.selbu_ai_rate_limits AS current_bucket
    (bucket_key, window_started_at, request_count, updated_at)
  VALUES (v_key, pg_catalog.now(), 1, pg_catalog.now())
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_started_at = CASE
      WHEN current_bucket.window_started_at + pg_catalog.make_interval(secs => p_window_seconds) <= pg_catalog.now()
        THEN pg_catalog.now()
      ELSE current_bucket.window_started_at
    END,
    request_count = CASE
      WHEN current_bucket.window_started_at + pg_catalog.make_interval(secs => p_window_seconds) <= pg_catalog.now()
        THEN 1
      ELSE current_bucket.request_count + 1
    END,
    updated_at = pg_catalog.now()
  RETURNING request_count, window_started_at INTO v_count, v_started;

  RETURN pg_catalog.jsonb_build_object(
    'allowed', v_count <= p_limit,
    'limit', p_limit,
    'remaining', greatest(p_limit - v_count, 0),
    'reset_at', v_started + pg_catalog.make_interval(secs => p_window_seconds)
  );
END;
$$;


ALTER FUNCTION "public"."selbu_ai_rate_limit_v1"("p_limit" integer, "p_window_seconds" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_assign_initial_buyer_role_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."selbu_assign_initial_buyer_role_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_guard_product_listing"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_content_changed boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR public.selbu_is_marketplace_admin() THEN
    RETURN NEW;
  END IF;
  IF v_actor IS NULL OR NEW.seller_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Bidhaa lazima isimamiwe na akaunti ya muuzaji aliyeingia.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_actor AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Muuzaji lazima awe ameidhinishwa na SELBU MARKET.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    v_content_changed := true;
  ELSE
    IF NEW.seller_id IS DISTINCT FROM OLD.seller_id THEN
      RAISE EXCEPTION 'Umiliki wa bidhaa hauwezi kubadilishwa na muuzaji.';
    END IF;
    v_content_changed :=
      NEW.name IS DISTINCT FROM OLD.name
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.image_url IS DISTINCT FROM OLD.image_url
      OR NEW.quantity_unit IS DISTINCT FROM OLD.quantity_unit;
  END IF;
  IF v_content_changed THEN
    IF NEW.truthfulness_confirmed IS DISTINCT FROM true
       OR NEW.truthfulness_policy_version IS DISTINCT FROM '2026-12-03-v1' THEN
      RAISE EXCEPTION 'Thibitisha ukweli wa taarifa za bidhaa kwa sera ya sasa kabla ya kutuma.';
    END IF;
    IF nullif(pg_catalog.btrim(coalesce(NEW.name, '')), '') IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(NEW.name)) NOT BETWEEN 3 AND 100
       OR nullif(pg_catalog.btrim(coalesce(NEW.description, '')), '') IS NULL
       OR pg_catalog.char_length(NEW.description) NOT BETWEEN 20 AND 2000
       OR nullif(pg_catalog.btrim(coalesce(NEW.category, '')), '') IS NULL
       OR NEW.price IS NULL OR NEW.price <= 0
       OR NEW.stock IS NULL OR NEW.stock < 0
       OR nullif(pg_catalog.btrim(coalesce(NEW.image_url, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Taarifa za bidhaa hazijakamilika au si sahihi.';
    END IF;
    IF public.selbu_listing_text_has_contact(concat_ws(' ', NEW.name, NEW.description)) THEN
      RAISE EXCEPTION 'Namba, email, viungo vya mawasiliano na maelekezo ya malipo nje ya SELBU MARKET hayaruhusiwi.';
    END IF;
    NEW.truthfulness_confirmed := true;
    NEW.truthfulness_policy_version := '2026-12-03-v1';
    NEW.truthfulness_accepted_at := pg_catalog.now();
    NEW.truthfulness_accepted_by := v_actor;
    NEW.is_active := false;
    NEW.status := 'pending';
    NEW.moderation_status := 'pending';
    NEW.moderation_reason := NULL;
    NEW.moderation_checked_at := NULL;
    NEW.moderation_provider := NULL;
    NEW.archived_at := NULL;
    NEW.archived_by := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.truthfulness_confirmed := OLD.truthfulness_confirmed;
    NEW.truthfulness_policy_version := OLD.truthfulness_policy_version;
    NEW.truthfulness_accepted_at := OLD.truthfulness_accepted_at;
    NEW.truthfulness_accepted_by := OLD.truthfulness_accepted_by;
    NEW.is_active := OLD.is_active;
    NEW.status := OLD.status;
    NEW.moderation_status := OLD.moderation_status;
    NEW.moderation_reason := OLD.moderation_reason;
    NEW.moderation_checked_at := OLD.moderation_checked_at;
    NEW.moderation_provider := OLD.moderation_provider;
    NEW.archived_at := OLD.archived_at;
    NEW.archived_by := OLD.archived_by;
  ELSE
    NEW.is_active := false;
    NEW.status := 'pending';
    NEW.moderation_status := 'pending';
    NEW.moderation_reason := NULL;
    NEW.moderation_checked_at := NULL;
    NEW.moderation_provider := NULL;
    NEW.archived_at := NULL;
    NEW.archived_by := NULL;
    NEW.truthfulness_accepted_at := pg_catalog.now();
    NEW.truthfulness_accepted_by := v_actor;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."selbu_guard_product_listing"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_is_marketplace_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma
    WHERE ma.user_id = auth.uid()
  );
$$;


ALTER FUNCTION "public"."selbu_is_marketplace_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_listing_text_has_contact"("p_text" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    SET "search_path" TO ''
    AS $_$
  SELECT
    coalesce(p_text, '') ~* '[A-Z0-9._%+-]+[[:space:]]*(@|\[at\]|\(at\))[[:space:]]*[A-Z0-9.-]+[[:space:]]*(\.|\[dot\]|\(dot\))[[:space:]]*[A-Z]{2,}'
    OR coalesce(p_text, '') ~* '(https?://|www\.|wa\.me/|t\.me/|instagram\.com|facebook\.com|tiktok\.com|snapchat\.com|x\.com/)'
    OR coalesce(p_text, '') ~* '(^|[^0-9])((\+?255|00255)[[:space:].()/-]*[67][0-9][0-9]([[:space:].()/-]*[0-9]){6}|0[67][0-9][0-9]([[:space:].()/-]*[0-9]){6})([^0-9]|$)'
    OR coalesce(p_text, '') ~* '(@[A-Z0-9_.]{3,})'
    OR coalesce(p_text, '') ~* '(whats?app|wasap|telegram|dm me|inbox me|call me|text me|contact me|nipigie|wasiliana na mimi|namba yangu)'
    OR coalesce(p_text, '') ~* '(lipa moja kwa moja|tuma (pesa|hela) (kwenye|kwa)|mpesa (number|namba)|tigopesa (number|namba)|airtel money (number|namba)|halo pesa (number|namba))';
$_$;


ALTER FUNCTION "public"."selbu_listing_text_has_contact"("p_text" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_prevent_service_provider_self_approval"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.provider_id
     AND NOT EXISTS (SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()) THEN
    IF TG_OP = 'INSERT' AND (NEW.status <> 'pending' OR NEW.is_active <> false) THEN
      RAISE EXCEPTION 'New service listings must enter moderation as pending and inactive' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
      RAISE EXCEPTION 'Service moderation status can only be changed by SELBU moderators' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."selbu_prevent_service_provider_self_approval"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_record_product_truthfulness_declaration"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_content_changed boolean := TG_OP = 'INSERT';
BEGIN
  IF auth.role() = 'service_role' OR public.selbu_is_marketplace_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    v_content_changed :=
      NEW.name IS DISTINCT FROM OLD.name
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.image_url IS DISTINCT FROM OLD.image_url
      OR NEW.quantity_unit IS DISTINCT FROM OLD.quantity_unit;
  END IF;
  IF v_content_changed THEN
    INSERT INTO public.seller_product_truthfulness_declarations
      (product_id, seller_id, policy_version, accepted_at, product_snapshot)
    VALUES (
      NEW.id, NEW.seller_id, NEW.truthfulness_policy_version,
      coalesce(NEW.truthfulness_accepted_at, pg_catalog.now()),
      pg_catalog.jsonb_build_object(
        'name', NEW.name, 'description', NEW.description, 'price', NEW.price,
        'category', NEW.category, 'stock', NEW.stock, 'quantity_unit', NEW.quantity_unit,
        'image_url', NEW.image_url
      )
    );
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."selbu_record_product_truthfulness_declaration"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_require_active_seller_for_order_item_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = NEW.seller_id AND r.role = 'seller' AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'The seller is no longer active on SELBU MARKET.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."selbu_require_active_seller_for_order_item_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_require_active_seller_role_for_product_write_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."selbu_require_active_seller_role_for_product_write_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_require_active_seller_role_for_service_write_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."selbu_require_active_seller_role_for_service_write_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_require_buyer_role_for_order_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."selbu_require_buyer_role_for_order_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_require_buyer_role_for_service_booking_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."selbu_require_buyer_role_for_service_booking_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."selbu_sync_approved_seller_role_v1"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."selbu_sync_approved_seller_role_v1"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seller_archive_product"("p_product_id" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_seller_id uuid;
  v_archived_at timestamptz;
  v_stock integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT p.seller_id, p.archived_at, p.stock
  INTO v_seller_id, v_archived_at, v_stock
  FROM public.products p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND OR v_seller_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Product not found or access denied';
  END IF;

  IF v_archived_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_archived', true,
      'product_id', p_product_id
    );
  END IF;

  UPDATE public.products
  SET archived_at = now(),
      archived_by = auth.uid(),
      is_active = false
  WHERE id = p_product_id
    AND seller_id = auth.uid()
    AND archived_at IS NULL;

  RETURN jsonb_build_object(
    'success', true,
    'already_archived', false,
    'product_id', p_product_id,
    'stock_at_archive', v_stock
  );
END;
$$;


ALTER FUNCTION "public"."seller_archive_product"("p_product_id" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seller_get_order_fulfillment_details"("p_order_item_id" "uuid") RETURNS TABLE("delivery_address" "text", "delivery_phone" "text", "access_logged_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_item record;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_user_id AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Approved seller account required';
  END IF;

  SELECT
    oi.id,
    oi.order_id,
    oi.seller_id,
    oi.status AS item_status,
    o.buyer_id,
    o.status AS order_status,
    o.delivery_address,
    o.delivery_phone
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
    AND oi.seller_id = v_user_id
  FOR UPDATE OF oi;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order item not found or not owned by this seller.';
  END IF;

  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped')
     OR v_item.item_status NOT IN ('pending', 'processing', 'shipped') THEN
    RAISE EXCEPTION 'Delivery details are available only during active fulfillment of a verified paid order.';
  END IF;

  IF to_regclass('public.order_item_refund_requests') IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.order_item_refund_requests rr
       WHERE rr.order_item_id = p_order_item_id
         AND rr.request_status IN ('countdown_active', 'return_review_required', 'mobile_money_pending_provider')
     ) THEN
    RAISE EXCEPTION 'Delivery details are temporarily restricted while this item has an active refund or return review.';
  END IF;

  INSERT INTO public.seller_delivery_data_access_logs (
    order_item_id, order_id, seller_id, buyer_id
  )
  VALUES (
    v_item.id, v_item.order_id, v_user_id, v_item.buyer_id
  );

  RETURN QUERY
  SELECT
    v_item.delivery_address::text,
    v_item.delivery_phone::text,
    now();
END;
$$;


ALTER FUNCTION "public"."seller_get_order_fulfillment_details"("p_order_item_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seller_get_order_items_with_order_summary"() RETURNS TABLE("id" "uuid", "order_id" "uuid", "product_name" "text", "quantity" integer, "seller_amount" numeric, "created_at" timestamp with time zone, "status" "text", "shipped_at" timestamp with time zone, "delivered_at" timestamp with time zone, "tracking_number" "text", "delivery_provider" "text", "order_number" "text", "order_status" "text", "order_created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_applications sa
    WHERE sa.user_id = v_user_id
      AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Approved seller account required';
  END IF;

  RETURN QUERY
  SELECT
    oi.id,
    oi.order_id,
    oi.product_name,
    oi.quantity,
    oi.seller_amount,
    oi.created_at,
    oi.status,
    oi.shipped_at,
    oi.delivered_at,
    oi.tracking_number,
    oi.delivery_provider,
    o.order_number,
    o.status,
    o.created_at
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.seller_id = v_user_id
  ORDER BY oi.created_at DESC;
END;
$$;


ALTER FUNCTION "public"."seller_get_order_items_with_order_summary"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seller_remove_product_offer_v1"("p_product_id" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  UPDATE public.product_price_offers
  SET is_active = false, updated_at = now()
  WHERE product_id = p_product_id AND seller_id = v_user_id;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'OFA YA BIDHAA HAIPATIKANI KWENYE AKAUNTI YAKO.';
  END IF;

  RETURN jsonb_build_object('success', true, 'product_id', p_product_id);
END;
$$;


ALTER FUNCTION "public"."seller_remove_product_offer_v1"("p_product_id" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seller_respond_to_cancellation_request"("p_request_id" "uuid", "p_response" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_request record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Tafadhali ingia kwanza.'; END IF;
  IF p_response IS NULL OR char_length(trim(p_response)) < 10
     OR char_length(trim(p_response)) > 1000 THEN
    RAISE EXCEPTION 'Jibu liwe na herufi 10 hadi 1,000.';
  END IF;

  SELECT cr.id, cr.order_id, cr.request_status, cr.buyer_id
  INTO v_request
  FROM public.order_cancellation_requests cr
  WHERE cr.id = p_request_id
    AND EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.order_id = cr.order_id AND oi.seller_id = auth.uid()
    )
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Ombi halijapatikana au huna ruhusa.'; END IF;
  IF v_request.request_status NOT IN (
    'under_review', 'auto_approved_refund_pending', 'return_refund_required'
  ) THEN
    RAISE EXCEPTION 'Ombi hili halipokei majibu mapya.';
  END IF;

  UPDATE public.order_cancellation_requests
  SET seller_response = trim(p_response),
      seller_responded_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    p_request_id, auth.uid(), v_request.request_status,
    v_request.request_status, 'Seller response: ' || trim(p_response)  );

  INSERT INTO public.notifications (user_id, order_id, title, message, type)
  VALUES (
    v_request.buyer_id, v_request.order_id,
    'Seller amejibu cancellation request',
    'Seller ameongeza maelezo kwenye ombi lako. Fungua Order Details kuona jibu.',
    'order_update'
  );

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id);
END;
$$;


ALTER FUNCTION "public"."seller_respond_to_cancellation_request"("p_request_id" "uuid", "p_response" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seller_set_product_offer_v1"("p_product_id" bigint, "p_original_price" numeric, "p_offer_price" numeric, "p_starts_at" timestamp with time zone DEFAULT "now"(), "p_ends_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_product public.products%ROWTYPE;
  v_offer_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  IF p_product_id IS NULL OR p_original_price IS NULL OR p_offer_price IS NULL
     OR p_original_price <= 0 OR p_offer_price <= 0
     OR p_offer_price >= p_original_price THEN
    RAISE EXCEPTION 'Bei za ofa si sahihi. Bei ya ofa lazima iwe chini ya bei ya awali.';
  END IF;

  IF p_starts_at IS NULL OR (p_ends_at IS NOT NULL AND p_ends_at <= p_starts_at) THEN
    RAISE EXCEPTION 'Muda wa ofa si sahihi.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND OR v_product.seller_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Bidhaa haijapatikana kwenye akaunti yako.';
  END IF;

  IF v_product.is_active IS DISTINCT FROM true
     OR v_product.status <> 'active'
     OR v_product.moderation_status <> 'approved' THEN
    RAISE EXCEPTION 'Ni bidhaa zilizoidhinishwa na zinazouzwa pekee zinazoweza kuwekwa kwenye ofa.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications
    WHERE user_id = v_user_id AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Akaunti ya muuzaji haijaidhinishwa kwa sasa.';
  END IF;

  IF round(v_product.price::numeric, 2) <> round(p_original_price, 2) THEN
    RAISE EXCEPTION 'Bei ya awali lazima ilingane na bei ya sasa iliyohifadhiwa kwenye bidhaa.';
  END IF;

  INSERT INTO public.product_price_offers (
    product_id, seller_id, original_price, offer_price, is_active, starts_at, ends_at, updated_at
  )
  VALUES (
    p_product_id, v_user_id, round(p_original_price, 2), round(p_offer_price, 2), true, p_starts_at, p_ends_at, now()
  )
  ON CONFLICT (product_id) DO UPDATE SET
    seller_id = EXCLUDED.seller_id,
    original_price = EXCLUDED.original_price,
    offer_price = EXCLUDED.offer_price,
    is_active = true,
    starts_at = EXCLUDED.starts_at,
    ends_at = EXCLUDED.ends_at,
    updated_at = now()
  RETURNING id INTO v_offer_id;

  RETURN jsonb_build_object('success', true, 'offer_id', v_offer_id, 'product_id', p_product_id);
END;
$$;


ALTER FUNCTION "public"."seller_set_product_offer_v1"("p_product_id" bigint, "p_original_price" numeric, "p_offer_price" numeric, "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seller_update_order_item_status"("p_order_item_id" "uuid", "p_new_status" "text", "p_tracking_number" "text" DEFAULT NULL::"text", "p_delivery_provider" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_item record;
  v_user_id uuid;
  v_application_status text;
  v_old_status text;
  v_active_items integer;
  v_started_items integer;
  v_shipped_items integer;
  v_parent_status text;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  IF p_new_status NOT IN ('processing', 'shipped') THEN
    RAISE EXCEPTION 'Status uliyochagua hairuhusiwi.';
  END IF;

  SELECT status
  INTO v_application_status
  FROM public.seller_applications
  WHERE user_id = v_user_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_application_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Akaunti yako ya muuzaji haijaidhinishwa.';
  END IF;

  SELECT
    oi.id,
    oi.order_id,
    oi.seller_id,
    oi.status,
    oi.product_name,
    o.buyer_id,
    o.status AS order_status
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
  FOR UPDATE OF oi, o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bidhaa ya oda haijapatikana.';
  END IF;

  IF v_item.seller_id <> v_user_id THEN
    RAISE EXCEPTION 'Huna ruhusa ya kubadilisha bidhaa hii.';
  END IF;

  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped') THEN
    RAISE EXCEPTION 'Oda lazima iwe imelipiwa na haijakamilika kabla ya kuendelea.';
  END IF;

  IF p_new_status = 'processing' AND v_item.status <> 'pending' THEN
    RAISE EXCEPTION 'Bidhaa hii haiwezi kuidhinishwa katika hatua yake ya sasa.';
  END IF;

  IF p_new_status = 'shipped' AND v_item.status <> 'processing' THEN
    RAISE EXCEPTION 'Bidhaa lazima iwe imeidhinishwa na kuandaliwa kabla ya kusafirishwa.';
  END IF;

  IF p_new_status = 'shipped'
     AND (
       NULLIF(trim(p_tracking_number), '') IS NULL
       OR NULLIF(trim(p_delivery_provider), '') IS NULL
     ) THEN
    RAISE EXCEPTION 'Weka tracking number na jina la kampuni ya delivery.';
  END IF;

  v_old_status := v_item.status;

  UPDATE public.order_items
  SET
    status = p_new_status,
    shipped_at = CASE
      WHEN p_new_status = 'shipped' THEN now()
      ELSE shipped_at
    END,
    tracking_number = CASE
      WHEN p_new_status = 'shipped'
      THEN NULLIF(trim(p_tracking_number), '')
      ELSE tracking_number
    END,
    delivery_provider = CASE
      WHEN p_new_status = 'shipped'
      THEN NULLIF(trim(p_delivery_provider), '')
      ELSE delivery_provider
    END
  WHERE id = p_order_item_id
    AND status = v_old_status;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hali ya bidhaa imebadilika. Tafadhali pakia upya oda.';
  END IF;

  INSERT INTO public.order_status_history (
    order_item_id, old_status, new_status, changed_by, note
  )
  VALUES (
    p_order_item_id,
    v_old_status,
    p_new_status,
    v_user_id,
    COALESCE(
      NULLIF(trim(p_note), ''),
      CASE
        WHEN p_new_status = 'processing'
          THEN 'Muuzaji ameidhinisha oda iliyolipiwa na kuanza maandalizi.'
        ELSE 'Muuzaji amerekodi usafirishaji na taarifa za ufuatiliaji.'
      END
    )
  );

  -- Aggregate parent progress without allowing one seller's approval to
  -- approve another seller's item.
  SELECT
    COUNT(*) FILTER (
      WHERE status NOT IN ('cancelled', 'refunded')
    )::integer,
    COUNT(*) FILTER (
      WHERE status IN ('processing', 'shipped', 'delivered')
    )::integer,
    COUNT(*) FILTER (
      WHERE status IN ('shipped', 'delivered')
    )::integer
  INTO v_active_items, v_started_items, v_shipped_items
  FROM public.order_items
  WHERE order_id = v_item.order_id;

  v_parent_status := 'paid';

  IF v_active_items > 0 AND v_shipped_items = v_active_items THEN
    v_parent_status := 'shipped';
  ELSIF v_started_items > 0 THEN
    v_parent_status := 'processing';
  END IF;

  UPDATE public.orders
  SET status = v_parent_status,
      updated_at = now()
  WHERE id = v_item.order_id
    AND status IN ('paid', 'processing', 'shipped');

  IF v_item.buyer_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, order_id, order_item_id, title, message, type
    )
    VALUES (
      v_item.buyer_id,
      v_item.order_id,
      p_order_item_id,
      CASE
        WHEN p_new_status = 'processing'
          THEN 'Muuzaji ameidhinisha oda yako'
        ELSE 'Bidhaa yako imesafirishwa'
      END,
      CASE
        WHEN p_new_status = 'processing'
          THEN 'Muuzaji ameidhinisha oda iliyolipiwa na ameanza kuandaa: ' || v_item.product_name
        ELSE 'Bidhaa yako imesafirishwa: ' || v_item.product_name ||
          '. Tracking: ' || trim(p_tracking_number)
      END,
      'order_update'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_item.order_id,
    'order_item_id', p_order_item_id,
    'old_status', v_old_status,
    'new_status', p_new_status,
    'order_status', v_parent_status
  );
END;
$$;


ALTER FUNCTION "public"."seller_update_order_item_status"("p_order_item_id" "uuid", "p_new_status" "text", "p_tracking_number" "text", "p_delivery_provider" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_customer_account_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


ALTER FUNCTION "public"."set_customer_account_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_customer_default_address"("p_address_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.customer_addresses
    where id = p_address_id and user_id = auth.uid()
  ) then
    raise exception 'Address not found';
  end if;

  update public.customer_addresses
  set is_default = false
  where user_id = auth.uid() and is_default = true;

  update public.customer_addresses
  set is_default = true, updated_at = now()
  where id = p_address_id and user_id = auth.uid();
end;
$$;


ALTER FUNCTION "public"."set_customer_default_address"("p_address_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_seller_payment_method_state"("p_method_id" "uuid", "p_is_active" boolean, "p_is_primary" boolean) RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ SELECT private.set_seller_payment_method_state(
  p_method_id, p_is_active, p_is_primary
); $$;


ALTER FUNCTION "public"."set_seller_payment_method_state"("p_method_id" "uuid", "p_is_active" boolean, "p_is_primary" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_user_cart_item_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_user_cart_item_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."stamp_order_item_lifecycle_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'processing' THEN
    NEW.seller_approved_at := COALESCE(NEW.seller_approved_at, now());
    NEW.seller_approved_by := COALESCE(NEW.seller_approved_by, auth.uid());
  END IF;

  IF OLD.status = 'shipped' AND NEW.status = 'delivered' THEN
    NEW.delivered_at := COALESCE(NEW.delivered_at, now());
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."stamp_order_item_lifecycle_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_order_cancellation_request"("p_order_id" "uuid", "p_reason_code" "text", "p_explanation" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_order record;
  v_total integer;
  v_delivered integer;
  v_shipped integer;
  v_started integer;
  v_stage text;
  v_status text;
  v_decision_reason text;
  v_request_id uuid;
  v_reference text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Tafadhali ingia kwanza.'; END IF;
  IF p_reason_code NOT IN (
    'changed_mind', 'wrong_order', 'seller_delivery_delay',
    'product_seller_issue', 'payment_pricing_problem', 'other'
  ) THEN RAISE EXCEPTION 'Sababu ya cancellation si sahihi.'; END IF;
  IF p_explanation IS NULL OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000
     OR (p_reason_code = 'other' AND char_length(trim(p_explanation)) < 20) THEN
    RAISE EXCEPTION 'Maelezo yawe na herufi 10 hadi 1,000; kwa sababu nyingine angalau herufi 20.';
  END IF;

  SELECT id, buyer_id, status, total_amount
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND buyer_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Oda haijapatikana.'; END IF;
  IF v_order.status NOT IN ('paid', 'processing', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Oda hii haiko kwenye hatua inayoruhusu cancellation request.';
  END IF;

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE status = 'delivered')::integer,
    COUNT(*) FILTER (WHERE status = 'shipped')::integer,
    COUNT(*) FILTER (WHERE status IN ('processing', 'shipped', 'delivered'))::integer
  INTO v_total, v_delivered, v_shipped, v_started
  FROM public.order_items
  WHERE order_id = v_order.id;

  IF (v_order.status = 'delivered' OR v_delivered > 0) AND v_total > 0 THEN
    v_stage := 'delivered';
    v_status := 'return_refund_required';
    v_decision_reason := 'Bidhaa tayari zimepokelewa. Tumia mchakato wa return/refund au report a problem.';
  ELSIF v_shipped > 0 OR v_order.status = 'shipped' THEN
    v_stage := 'in_transit';
    v_status := 'return_refund_required';
    v_decision_reason := 'Usafirishaji umeanza. Ombi limeelekezwa kwenye ukaguzi wa delivery/return; refund haijaidhinishwa.';
  ELSIF v_started > 0 OR v_order.status = 'processing' THEN
    v_stage := 'seller_preparing';
    v_status := 'under_review';
    v_decision_reason := 'Muuzaji ameanza maandalizi. Ombi linahitaji tathmini ya maendeleo na gharama halisi.';
  ELSE
    v_stage := 'paid_not_started';
    IF p_reason_code = 'payment_pricing_problem' THEN
      v_status := 'under_review';
      v_decision_reason := 'Hakuna bidhaa iliyoanza kuandaliwa, lakini tatizo la malipo/bei linahitaji kuhakikiwa dhidi ya transaction halisi.';
    ELSE
      v_status := 'auto_approved_refund_pending';
      v_decision_reason := 'Hakuna bidhaa iliyoanza kuandaliwa. Cancellation imekubaliwa kwa hatua ya refund review; fedha hazijarejeshwa.';
    END IF;
  END IF;

  v_reference := 'CAN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.order_cancellation_requests (
    request_reference, order_id, buyer_id, reason_code, explanation,
    order_stage, request_status, decision_reason, refund_amount_under_review
  )
  VALUES (
    v_reference, v_order.id, auth.uid(), p_reason_code, trim(p_explanation),
    v_stage, v_status, v_decision_reason, v_order.total_amount
  )
  RETURNING id INTO v_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    v_request_id, auth.uid(), NULL, v_status, v_decision_reason
  );

  INSERT INTO public.notifications (user_id, order_id, title, message, type)
  SELECT DISTINCT oi.seller_id, v_order.id,
    'Buyer ametuma cancellation request',
    'Ombi ' || v_reference || ' linahitaji kuangaliwa. Fungua Seller Center > Orders.',
    'order_update'
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  RETURN jsonb_build_object(
    'success', true, 'request_id', v_request_id,
    'request_reference', v_reference, 'request_status', v_status,
    'order_stage', v_stage, 'decision_reason', v_decision_reason,
    'refund_amount_under_review', v_order.total_amount,
    'refund_executed', false
  );
END;
$$;


ALTER FUNCTION "public"."submit_order_cancellation_request"("p_order_id" "uuid", "p_reason_code" "text", "p_explanation" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_order_item_refund_request"("p_order_item_id" "uuid", "p_reason_code" "text", "p_explanation" "text", "p_refund_method" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_item record;
  v_payment record;
  v_request_id uuid;
  v_reference text;
  v_amount numeric(14,2);
  v_initial_status text;
  v_due_at timestamptz;
  v_recovery boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwanza.';
  END IF;

  IF p_reason_code NOT IN (
    'changed_mind', 'wrong_order', 'seller_delivery_delay',
    'product_seller_issue', 'payment_pricing_problem', 'other'
  ) THEN
    RAISE EXCEPTION 'Sababu ya refund haijatambulika.';
  END IF;
  IF p_explanation IS NULL
     OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000
     OR (p_reason_code = 'other' AND char_length(trim(p_explanation)) < 20) THEN
    RAISE EXCEPTION 'Maelezo yawe na herufi 10 hadi 1,000; kwa sababu nyingine angalau 20.';
  END IF;
  IF p_refund_method NOT IN ('selbu_wallet', 'mobile_money') THEN
    RAISE EXCEPTION 'Chagua SELBU Wallet au Mobile Money.';
  END IF;

  SELECT
    oi.id, oi.order_id, oi.seller_id, oi.product_name, oi.quantity,
    oi.unit_price, oi.gross_amount, oi.commission_amount, oi.seller_amount,
    oi.status AS item_status, o.buyer_id, o.status AS order_status
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
    AND o.buyer_id = auth.uid()
  FOR UPDATE OF oi, o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bidhaa haijapatikana kwenye oda yako.';
  END IF;
  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Oda lazima iwe na malipo yaliyothibitishwa.';
  END IF;
  IF v_item.item_status NOT IN ('pending', 'processing', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Bidhaa hii haiwezi kuombewa refund katika hali yake ya sasa.';
  END IF;

  SELECT id, amount, currency
  INTO v_payment
  FROM public.marketplace_payment_transactions
  WHERE order_id = v_item.order_id
    AND buyer_id = auth.uid()
    AND payment_status = 'successful'
  ORDER BY verified_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hakuna malipo yaliyothibitishwa kwa oda hii. Refund haiwezi kuanzishwa.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_cancellation_requests cr
    WHERE cr.order_id = v_item.order_id
      AND (cr.order_item_id IS NULL OR cr.order_item_id = v_item.id)
      AND cr.request_status IN (
        'auto_approved_refund_pending', 'under_review',
        'return_refund_required', 'approved_refund_pending',
        'refund_processing'
      )
  ) THEN
    RAISE EXCEPTION 'Tayari kuna ombi la cancellation/refund linalohusiana na bidhaa au oda hii.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_item_refund_requests rr
    WHERE rr.order_item_id = v_item.id
      AND rr.request_status <> 'rejected'
  ) THEN
    RAISE EXCEPTION 'Tayari kuna ombi au refund iliyokamilika kwa bidhaa hii.';
  END IF;

  v_amount := COALESCE(
    v_item.gross_amount,
    (v_item.unit_price * v_item.quantity) + COALESCE(v_item.commission_amount, 0),
    v_item.seller_amount
  );
  IF v_amount IS NULL OR v_amount <= 0 THEN
    RAISE EXCEPTION 'Kiasi cha refund ya bidhaa hakijathibitishwa.';
  END IF;

  -- A buyer-confirmed delivered item goes to return review, not the automatic
  -- pre-receipt refund countdown. A shipped but unconfirmed item can be refunded
  -- under the selected policy; the seller is separately alerted to recover it.
  IF v_item.item_status = 'delivered' THEN
    v_initial_status := 'return_review_required';
    v_due_at := NULL;
  ELSE
    v_initial_status := 'countdown_active';
    v_due_at := now() + interval '15 minutes';
    v_recovery := v_item.item_status = 'shipped';
  END IF;

  v_reference := 'SIR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.order_item_refund_requests (
    request_reference, order_id, order_item_id, buyer_id,
    payment_transaction_id, reason_code, explanation, refund_method,
    item_refund_amount, item_status_at_request, request_status,
    auto_process_at, recovery_required, recovery_note
  )
  VALUES (
    v_reference, v_item.order_id, v_item.id, auth.uid(),
    v_payment.id, p_reason_code, trim(p_explanation), p_refund_method,
    v_amount, v_item.item_status, v_initial_status,
    v_due_at, v_recovery,
    CASE WHEN v_recovery
      THEN 'Bidhaa ilikuwa imesafirishwa. Seller anatakiwa kuratibu kurejesha/kuzuia mzigo; stock haitarejeshwa kiotomatiki.'
      ELSE NULL
    END
  )
  RETURNING id INTO v_request_id;

  INSERT INTO public.order_item_refund_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    v_request_id, auth.uid(), NULL, v_initial_status,
    CASE WHEN v_initial_status = 'countdown_active'
      THEN 'Ombi limekubaliwa kuingia kwenye countdown ya dakika 15. Mfumo utalichakata baada ya muda kuisha.'
      ELSE 'Bidhaa tayari imethibitishwa kupokelewa. Ombi limepelekwa kwenye return/refund review.'
    END
  );

  INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
  VALUES
  (
    v_item.seller_id, v_item.order_id, v_item.id,
    'Buyer ameomba refund ya bidhaa',
    'Ombi ' || v_reference || ' limefunguliwa kwa bidhaa ' || v_item.product_name ||
      CASE WHEN v_due_at IS NOT NULL THEN '. Countdown ya dakika 15 imeanza.' ELSE '. Bidhaa imepokelewa; return review inahitajika.' END,
    'order_update'
  ),
  (
    auth.uid(), v_item.order_id, v_item.id,
    'Ombi lako la refund limepokelewa',
    CASE WHEN v_due_at IS NOT NULL
      THEN 'Countdown ya dakika 15 imeanza. Ikiwa umechagua SELBU Wallet, refund itachakatwa kiotomatiki baada ya muda kuisha na uthibitisho wa malipo.'
      ELSE 'Bidhaa hii tayari imethibitishwa kupokelewa. Ombi lako limepelekwa kwenye mchakato wa return/refund review.'
    END,
    'order_update'
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_request_id,
    'request_reference', v_reference,
    'request_status', v_initial_status,
    'refund_method', p_refund_method,
    'item_refund_amount', v_amount,
    'auto_process_at', v_due_at,
    'countdown_seconds', CASE WHEN v_due_at IS NULL THEN 0 ELSE 900 END,
    'recovery_required', v_recovery,
    'refund_executed', false
  );
END;
$$;


ALTER FUNCTION "public"."submit_order_item_refund_request"("p_order_item_id" "uuid", "p_reason_code" "text", "p_explanation" "text", "p_refund_method" "text") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."auth_provider_settings" (
    "id" boolean DEFAULT true NOT NULL,
    "email_enabled" boolean DEFAULT true NOT NULL,
    "google_enabled" boolean DEFAULT true NOT NULL,
    "apple_enabled" boolean DEFAULT false NOT NULL,
    "phone_enabled" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "auth_provider_settings_id_check" CHECK (("id" = true))
);


ALTER TABLE "public"."auth_provider_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."buyer_delivery_confirmation_credentials" (
    "user_id" "uuid" NOT NULL,
    "pin_hash" "text" NOT NULL,
    "pin_expires_at" timestamp with time zone NOT NULL,
    "failed_attempts" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "buyer_delivery_confirmation_credentials_failed_attempts_check" CHECK (("failed_attempts" >= 0))
);


ALTER TABLE "public"."buyer_delivery_confirmation_credentials" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."buyer_delivery_confirmation_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "idempotency_key" "uuid" NOT NULL,
    "result" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."buyer_delivery_confirmation_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."buyer_wishlist" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "product_id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."buyer_wishlist" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customer_addresses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "label" "text" DEFAULT 'Home'::"text" NOT NULL,
    "full_name" "text" NOT NULL,
    "phone" "text" NOT NULL,
    "alternative_phone" "text",
    "country" "text" DEFAULT 'Tanzania'::"text" NOT NULL,
    "region" "text" NOT NULL,
    "district" "text" NOT NULL,
    "ward" "text" NOT NULL,
    "street" "text" NOT NULL,
    "house_number" "text",
    "delivery_instructions" "text",
    "is_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "latitude" double precision,
    "longitude" double precision,
    "location_captured_at" timestamp with time zone,
    "location_consent_at" timestamp with time zone,
    CONSTRAINT "customer_addresses_gps_consent_check" CHECK (((("latitude" IS NULL) AND ("longitude" IS NULL) AND ("location_captured_at" IS NULL) AND ("location_consent_at" IS NULL)) OR (("latitude" IS NOT NULL) AND ("longitude" IS NOT NULL) AND ("location_captured_at" IS NOT NULL) AND ("location_consent_at" IS NOT NULL)))),
    CONSTRAINT "customer_addresses_gps_coordinate_pair_check" CHECK (((("latitude" IS NULL) AND ("longitude" IS NULL)) OR ((("latitude" >= ('-90'::integer)::double precision) AND ("latitude" <= (90)::double precision)) AND (("longitude" >= ('-180'::integer)::double precision) AND ("longitude" <= (180)::double precision)))))
);


ALTER TABLE "public"."customer_addresses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customer_feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "message" "text" NOT NULL,
    "status" "text" DEFAULT 'new'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customer_feedback_message_length" CHECK ((("char_length"("message") >= 10) AND ("char_length"("message") <= 3000))),
    CONSTRAINT "customer_feedback_status_check" CHECK (("status" = ANY (ARRAY['new'::"text", 'reviewed'::"text", 'resolved'::"text"])))
);


ALTER TABLE "public"."customer_feedback" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customer_support_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "reference_number" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "full_name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "phone" "text" NOT NULL,
    "category" "text" NOT NULL,
    "order_number" "text",
    "subject" "text" NOT NULL,
    "description" "text" NOT NULL,
    "status" "text" DEFAULT 'Open'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "priority" "text" DEFAULT 'normal'::"text" NOT NULL,
    "department" "text" DEFAULT 'general'::"text" NOT NULL,
    "escalation_level" integer DEFAULT 0 NOT NULL,
    "sla_due_at" timestamp with time zone,
    "first_response_at" timestamp with time zone,
    "resolved_at" timestamp with time zone,
    "closed_at" timestamp with time zone,
    "last_message_at" timestamp with time zone,
    "satisfaction_rating" integer,
    "satisfaction_feedback" "text",
    "order_item_id" "uuid",
    "channel" "text" DEFAULT 'website'::"text" NOT NULL,
    "customer_initiated" boolean DEFAULT true NOT NULL,
    "intake_recorded_by" "uuid",
    "customer_verified_at" timestamp with time zone,
    "customer_verification_method" "text",
    "intake_note" "text",
    CONSTRAINT "customer_support_requests_category_check" CHECK (("category" = ANY (ARRAY['Order Issues'::"text", 'Payment Problems'::"text", 'Delivery Problems'::"text", 'Refund Requests'::"text", 'Product Complaints'::"text", 'Account Problems'::"text", 'Technical Issues'::"text", 'Other Inquiries'::"text"]))),
    CONSTRAINT "customer_support_requests_channel_check" CHECK (("channel" = ANY (ARRAY['website'::"text", 'whatsapp'::"text", 'phone'::"text", 'email'::"text"]))),
    CONSTRAINT "customer_support_requests_department_check" CHECK (("department" = ANY (ARRAY['general'::"text", 'orders'::"text", 'payments'::"text", 'delivery'::"text", 'refunds'::"text", 'seller_support'::"text", 'account_security'::"text", 'technical'::"text"]))),
    CONSTRAINT "customer_support_requests_escalation_level_check" CHECK ((("escalation_level" >= 0) AND ("escalation_level" <= 5))),
    CONSTRAINT "customer_support_requests_priority_check" CHECK (("priority" = ANY (ARRAY['low'::"text", 'normal'::"text", 'high'::"text", 'urgent'::"text"]))),
    CONSTRAINT "customer_support_requests_satisfaction_rating_check" CHECK ((("satisfaction_rating" IS NULL) OR (("satisfaction_rating" >= 1) AND ("satisfaction_rating" <= 5)))),
    CONSTRAINT "customer_support_requests_status_check" CHECK (("status" = ANY (ARRAY['Open'::"text", 'In Progress'::"text", 'Awaiting Customer Response'::"text", 'Resolved'::"text", 'Closed'::"text"])))
);


ALTER TABLE "public"."customer_support_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_admins" (
    "user_id" "uuid" NOT NULL,
    "assigned_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."marketplace_admins" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_commission_tiers" (
    "id" bigint NOT NULL,
    "min_price_exclusive" numeric,
    "max_price_inclusive" numeric,
    "commission_rate" numeric NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "commission_price_range_valid" CHECK ((("min_price_exclusive" IS NULL) OR ("max_price_inclusive" IS NULL) OR ("min_price_exclusive" < "max_price_inclusive"))),
    CONSTRAINT "commission_rate_valid" CHECK ((("commission_rate" >= (0)::numeric) AND ("commission_rate" <= (100)::numeric)))
);


ALTER TABLE "public"."marketplace_commission_tiers" OWNER TO "postgres";


ALTER TABLE "public"."marketplace_commission_tiers" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."marketplace_commission_tiers_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."marketplace_order_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "order_item_id" "uuid",
    "event_type" "text" NOT NULL,
    "previous_status" "text",
    "new_status" "text",
    "actor_id" "uuid",
    "actor_source" "text" DEFAULT 'system'::"text" NOT NULL,
    "provider_reference" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "marketplace_order_events_actor_source_check" CHECK (("actor_source" = ANY (ARRAY['user'::"text", 'system'::"text"])))
);


ALTER TABLE "public"."marketplace_order_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."marketplace_order_events" IS 'Append-only audit stream for verified order, payment, fulfillment, refund and payout-eligibility events. Does not represent money movement.';



CREATE TABLE IF NOT EXISTS "public"."marketplace_payment_receipts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "receipt_number" "text" NOT NULL,
    "payment_transaction_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "buyer_name" "text",
    "buyer_email" "text",
    "buyer_phone_masked" "text",
    "order_number" "text" NOT NULL,
    "provider_name" "text" NOT NULL,
    "payment_method" "text" NOT NULL,
    "provider_transaction_reference" "text" NOT NULL,
    "amount_paid" numeric(14,2) NOT NULL,
    "currency" "text" DEFAULT 'TZS'::"text" NOT NULL,
    "paid_at" timestamp with time zone NOT NULL,
    "items_snapshot" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "generated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "verification_statement" "text" DEFAULT 'This receipt confirms that SELBU MARKET has verified the payment associated with this order.'::"text" NOT NULL,
    CONSTRAINT "marketplace_payment_receipts_amount_paid_check" CHECK (("amount_paid" > (0)::numeric)),
    CONSTRAINT "marketplace_payment_receipts_currency_check" CHECK (("currency" = 'TZS'::"text"))
);


ALTER TABLE "public"."marketplace_payment_receipts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_payment_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "provider_name" "text" NOT NULL,
    "payment_method" "text" NOT NULL,
    "provider_transaction_reference" "text" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "currency" "text" DEFAULT 'TZS'::"text" NOT NULL,
    "payment_status" "text" DEFAULT 'successful'::"text" NOT NULL,
    "verified_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "marketplace_payment_transactions_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "marketplace_payment_transactions_currency_check" CHECK (("currency" = 'TZS'::"text")),
    CONSTRAINT "marketplace_payment_transactions_payment_method_check" CHECK ((("length"(TRIM(BOTH FROM "payment_method")) >= 2) AND ("length"(TRIM(BOTH FROM "payment_method")) <= 80))),
    CONSTRAINT "marketplace_payment_transactions_payment_status_check" CHECK (("payment_status" = 'successful'::"text")),
    CONSTRAINT "marketplace_payment_transactions_provider_name_check" CHECK ((("length"(TRIM(BOTH FROM "provider_name")) >= 2) AND ("length"(TRIM(BOTH FROM "provider_name")) <= 120)))
);


ALTER TABLE "public"."marketplace_payment_transactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_refund_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "payment_transaction_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "provider_name" "text" NOT NULL,
    "provider_refund_reference" "text" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "currency" "text" DEFAULT 'TZS'::"text" NOT NULL,
    "refund_status" "text" DEFAULT 'successful'::"text" NOT NULL,
    "verified_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "order_item_id" "uuid",
    CONSTRAINT "marketplace_refund_transactions_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "marketplace_refund_transactions_currency_check" CHECK (("currency" = 'TZS'::"text")),
    CONSTRAINT "marketplace_refund_transactions_refund_status_check" CHECK (("refund_status" = 'successful'::"text"))
);


ALTER TABLE "public"."marketplace_refund_transactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_seller_sub_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "sub_order_number" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."marketplace_seller_sub_orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_service_media" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "service_id" "uuid" NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "media_url" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "marketplace_service_media_media_url_check" CHECK (("length"("btrim"("media_url")) > 0)),
    CONSTRAINT "marketplace_service_media_sort_order_check" CHECK ((("sort_order" >= 0) AND ("sort_order" <= 12)))
);


ALTER TABLE "public"."marketplace_service_media" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_service_private" (
    "service_id" "uuid" NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "provider_contact" "text" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "marketplace_service_private_provider_contact_check" CHECK ((("length"("btrim"("provider_contact")) >= 7) AND ("length"("btrim"("provider_contact")) <= 40)))
);


ALTER TABLE "public"."marketplace_service_private" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."marketplace_services" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "service_category" "text" NOT NULL,
    "description" "text" NOT NULL,
    "location" "text" NOT NULL,
    "price" numeric(12,2) NOT NULL,
    "advance_amount" numeric(12,2) NOT NULL,
    "duration_minutes" integer DEFAULT 60 NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "is_active" boolean DEFAULT false NOT NULL,
    "moderation_reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "marketplace_services_check" CHECK ((("advance_amount" > (0)::numeric) AND ("advance_amount" <= "price"))),
    CONSTRAINT "marketplace_services_description_check" CHECK ((("length"("btrim"("description")) >= 20) AND ("length"("btrim"("description")) <= 3000))),
    CONSTRAINT "marketplace_services_duration_minutes_check" CHECK ((("duration_minutes" >= 15) AND ("duration_minutes" <= 1440))),
    CONSTRAINT "marketplace_services_location_check" CHECK ((("length"("btrim"("location")) >= 2) AND ("length"("btrim"("location")) <= 160))),
    CONSTRAINT "marketplace_services_price_check" CHECK (("price" > (0)::numeric)),
    CONSTRAINT "marketplace_services_service_category_check" CHECK ((("length"("btrim"("service_category")) >= 2) AND ("length"("btrim"("service_category")) <= 80))),
    CONSTRAINT "marketplace_services_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text", 'paused'::"text"]))),
    CONSTRAINT "marketplace_services_title_check" CHECK ((("length"("btrim"("title")) >= 4) AND ("length"("btrim"("title")) <= 120)))
);

ALTER TABLE "public"."marketplace_services" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "order_id" "uuid",
    "order_item_id" "uuid",
    "title" "text" NOT NULL,
    "message" "text" NOT NULL,
    "type" "text" DEFAULT 'order_update'::"text" NOT NULL,
    "is_read" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_cancellation_request_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "old_status" "text",
    "new_status" "text" NOT NULL,
    "note" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."order_cancellation_request_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_cancellation_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_reference" "text" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "reason_code" "text" NOT NULL,
    "explanation" "text" NOT NULL,
    "order_stage" "text" NOT NULL,
    "request_status" "text" NOT NULL,
    "decision_reason" "text" NOT NULL,
    "refund_amount_under_review" numeric(14,2),
    "seller_response" "text",
    "seller_responded_at" timestamp with time zone,
    "admin_response" "text",
    "decided_by" "uuid",
    "decided_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "appeal_explanation" "text",
    "appealed_at" timestamp with time zone,
    "order_item_id" "uuid",
    CONSTRAINT "order_cancellation_requests_explanation_check" CHECK ((("char_length"(TRIM(BOTH FROM "explanation")) >= 10) AND ("char_length"(TRIM(BOTH FROM "explanation")) <= 1000))),
    CONSTRAINT "order_cancellation_requests_order_stage_check" CHECK (("order_stage" = ANY (ARRAY['paid_not_started'::"text", 'seller_preparing'::"text", 'in_transit'::"text", 'delivered'::"text"]))),
    CONSTRAINT "order_cancellation_requests_reason_code_check" CHECK (("reason_code" = ANY (ARRAY['changed_mind'::"text", 'wrong_order'::"text", 'seller_delivery_delay'::"text", 'product_seller_issue'::"text", 'payment_pricing_problem'::"text", 'other'::"text"]))),
    CONSTRAINT "order_cancellation_requests_request_status_check" CHECK (("request_status" = ANY (ARRAY['auto_approved_refund_pending'::"text", 'under_review'::"text", 'return_refund_required'::"text", 'approved_refund_pending'::"text", 'rejected_with_reason'::"text", 'refund_processing'::"text", 'refunded'::"text"])))
);


ALTER TABLE "public"."order_cancellation_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_item_refund_request_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "old_status" "text",
    "new_status" "text" NOT NULL,
    "note" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."order_item_refund_request_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_item_refund_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_reference" "text" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "payment_transaction_id" "uuid" NOT NULL,
    "reason_code" "text" NOT NULL,
    "explanation" "text" NOT NULL,
    "refund_method" "text" NOT NULL,
    "item_refund_amount" numeric(14,2) NOT NULL,
    "item_status_at_request" "text" NOT NULL,
    "request_status" "text" NOT NULL,
    "auto_process_at" timestamp with time zone,
    "recovery_required" boolean DEFAULT false NOT NULL,
    "recovery_note" "text",
    "processed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "order_item_refund_requests_check" CHECK (((("request_status" = 'countdown_active'::"text") AND ("auto_process_at" IS NOT NULL)) OR ("request_status" <> 'countdown_active'::"text"))),
    CONSTRAINT "order_item_refund_requests_explanation_check" CHECK ((("char_length"(TRIM(BOTH FROM "explanation")) >= 10) AND ("char_length"(TRIM(BOTH FROM "explanation")) <= 1000))),
    CONSTRAINT "order_item_refund_requests_item_refund_amount_check" CHECK (("item_refund_amount" > (0)::numeric)),
    CONSTRAINT "order_item_refund_requests_item_status_at_request_check" CHECK (("item_status_at_request" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'shipped'::"text", 'delivered'::"text"]))),
    CONSTRAINT "order_item_refund_requests_reason_code_check" CHECK (("reason_code" = ANY (ARRAY['changed_mind'::"text", 'wrong_order'::"text", 'seller_delivery_delay'::"text", 'product_seller_issue'::"text", 'payment_pricing_problem'::"text", 'other'::"text"]))),
    CONSTRAINT "order_item_refund_requests_refund_method_check" CHECK (("refund_method" = ANY (ARRAY['selbu_wallet'::"text", 'mobile_money'::"text"]))),
    CONSTRAINT "order_item_refund_requests_request_status_check" CHECK (("request_status" = ANY (ARRAY['countdown_active'::"text", 'return_review_required'::"text", 'mobile_money_pending_provider'::"text", 'wallet_credited'::"text", 'mobile_money_refunded'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."order_item_refund_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."order_item_refund_requests" IS 'Item-level buyer refund requests with database-backed 15-minute countdown. Wallet credits require a verified original payment.';



COMMENT ON COLUMN "public"."order_item_refund_requests"."recovery_required" IS 'True when a shipped but not buyer-confirmed item was refunded; seller must arrange parcel recovery. No automatic stock restoration occurs.';



CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "product_id" bigint,
    "seller_id" "uuid" NOT NULL,
    "product_name" "text" NOT NULL,
    "quantity" integer NOT NULL,
    "seller_amount" numeric(12,2) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "unit_price" numeric DEFAULT 0 NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "shipped_at" timestamp with time zone,
    "delivered_at" timestamp with time zone,
    "tracking_number" "text",
    "delivery_provider" "text",
    "gross_amount" numeric DEFAULT 0 NOT NULL,
    "commission_rate" numeric DEFAULT 0 NOT NULL,
    "commission_amount" numeric DEFAULT 0 NOT NULL,
    "seller_approved_at" timestamp with time zone,
    "seller_approved_by" "uuid",
    "original_unit_price" numeric(14,2),
    "discount_amount" numeric(14,2) DEFAULT 0 NOT NULL,
    CONSTRAINT "order_items_commission_amount_check" CHECK (("commission_amount" >= (0)::numeric)),
    CONSTRAINT "order_items_commission_rate_check" CHECK ((("commission_rate" >= (0)::numeric) AND ("commission_rate" <= (100)::numeric))),
    CONSTRAINT "order_items_gross_amount_check" CHECK (("gross_amount" >= (0)::numeric)),
    CONSTRAINT "order_items_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "order_items_seller_amount_check" CHECK (("seller_amount" >= (0)::numeric)),
    CONSTRAINT "order_items_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'shipped'::"text", 'delivered'::"text", 'cancelled'::"text", 'refunded'::"text"]))),
    CONSTRAINT "order_items_unit_price_check" CHECK (("unit_price" >= (0)::numeric))
);


ALTER TABLE "public"."order_items" OWNER TO "postgres";


COMMENT ON COLUMN "public"."order_items"."seller_approved_at" IS 'Timestamp recorded when the seller approval RPC advances this item from pending to processing.';



COMMENT ON COLUMN "public"."order_items"."seller_approved_by" IS 'Authenticated seller recorded by the database when approving this order item.';



CREATE TABLE IF NOT EXISTS "public"."order_status_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "old_status" "text",
    "new_status" "text" NOT NULL,
    "changed_by" "uuid",
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."order_status_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_number" "text" NOT NULL,
    "buyer_id" "uuid",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "total_amount" numeric(12,2) NOT NULL,
    "delivery_address" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "delivery_phone" "text",
    "payment_expires_at" timestamp with time zone DEFAULT ("now"() + '00:30:00'::interval),
    "checkout_idempotency_key" "uuid",
    "checkout_request_hash" "text",
    CONSTRAINT "orders_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'paid'::"text", 'processing'::"text", 'shipped'::"text", 'delivered'::"text", 'cancelled'::"text", 'refunded'::"text", 'expired'::"text"]))),
    CONSTRAINT "orders_total_amount_check" CHECK (("total_amount" >= (0)::numeric))
);


ALTER TABLE "public"."orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."platform_account_access" (
    "user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "reason" "text",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "platform_account_access_reason_length" CHECK ((("reason" IS NULL) OR ("char_length"("reason") <= 1000))),
    CONSTRAINT "platform_account_access_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'suspended'::"text"])))
);


ALTER TABLE "public"."platform_account_access" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."platform_staff_audit_logs" (
    "id" bigint NOT NULL,
    "actor_user_id" "uuid" NOT NULL,
    "target_user_id" "uuid",
    "action" "text" NOT NULL,
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."platform_staff_audit_logs" OWNER TO "postgres";


ALTER TABLE "public"."platform_staff_audit_logs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."platform_staff_audit_logs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."platform_staff_invitations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text" NOT NULL,
    "role" "text" NOT NULL,
    "department" "text" NOT NULL,
    "permissions" "jsonb" DEFAULT '{"actions": []}'::"jsonb" NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '7 days'::interval) NOT NULL,
    "accepted_by" "uuid",
    "accepted_at" timestamp with time zone,
    "revoked_at" timestamp with time zone,
    CONSTRAINT "platform_staff_invitations_department_check" CHECK (("department" = ANY (ARRAY['general'::"text", 'orders'::"text", 'payments'::"text", 'delivery'::"text", 'refunds'::"text", 'seller_support'::"text", 'account_security'::"text", 'technical'::"text"]))),
    CONSTRAINT "platform_staff_invitations_email_lower" CHECK (("email" = "lower"("email"))),
    CONSTRAINT "platform_staff_invitations_expiry" CHECK (("expires_at" > "created_at")),
    CONSTRAINT "platform_staff_invitations_permissions_check" CHECK (("jsonb_typeof"("permissions") = 'object'::"text")),
    CONSTRAINT "platform_staff_invitations_role_check" CHECK (("role" = ANY (ARRAY['agent'::"text", 'senior_agent'::"text", 'supervisor'::"text", 'support_admin'::"text"])))
);


ALTER TABLE "public"."platform_staff_invitations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."platform_super_admins" (
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid"
);


ALTER TABLE "public"."platform_super_admins" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."premium_subscription_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "subscription_id" "uuid" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "event_type" "text" NOT NULL,
    "old_status" "text",
    "new_status" "text",
    "payment_id" "uuid",
    "actor_id" "uuid",
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "premium_subscription_events_event_type_check" CHECK (("event_type" = ANY (ARRAY['payment_verified'::"text", 'activated'::"text", 'renewed'::"text", 'expired'::"text", 'suspended'::"text", 'reinstated'::"text"])))
);


ALTER TABLE "public"."premium_subscription_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."premium_subscription_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "subscription_id" "uuid" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "provider_name" "text" NOT NULL,
    "payment_method" "text" NOT NULL,
    "provider_transaction_reference" "text" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "currency" "text" DEFAULT 'TZS'::"text" NOT NULL,
    "payment_status" "text" DEFAULT 'verified'::"text" NOT NULL,
    "verified_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "premium_subscription_payments_amount_check" CHECK (("amount" = (75000)::numeric)),
    CONSTRAINT "premium_subscription_payments_check" CHECK ((("payment_status" <> 'verified'::"text") OR ("verified_at" IS NOT NULL))),
    CONSTRAINT "premium_subscription_payments_currency_check" CHECK (("currency" = 'TZS'::"text")),
    CONSTRAINT "premium_subscription_payments_payment_method_check" CHECK ((("length"(TRIM(BOTH FROM "payment_method")) >= 2) AND ("length"(TRIM(BOTH FROM "payment_method")) <= 80))),
    CONSTRAINT "premium_subscription_payments_payment_status_check" CHECK (("payment_status" = ANY (ARRAY['pending'::"text", 'verified'::"text", 'failed'::"text"]))),
    CONSTRAINT "premium_subscription_payments_provider_name_check" CHECK ((("length"(TRIM(BOTH FROM "provider_name")) >= 2) AND ("length"(TRIM(BOTH FROM "provider_name")) <= 120)))
);


ALTER TABLE "public"."premium_subscription_payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."premium_subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'expired'::"text" NOT NULL,
    "amount" numeric(14,2) DEFAULT 75000 NOT NULL,
    "currency" "text" DEFAULT 'TZS'::"text" NOT NULL,
    "billing_period_days" integer DEFAULT 30 NOT NULL,
    "starts_at" timestamp with time zone,
    "expires_at" timestamp with time zone,
    "auto_renew" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "premium_subscriptions_amount_check" CHECK (("amount" = (75000)::numeric)),
    CONSTRAINT "premium_subscriptions_auto_renew_check" CHECK (("auto_renew" = false)),
    CONSTRAINT "premium_subscriptions_billing_period_days_check" CHECK (("billing_period_days" = 30)),
    CONSTRAINT "premium_subscriptions_check" CHECK ((("status" <> 'active'::"text") OR (("starts_at" IS NOT NULL) AND ("expires_at" IS NOT NULL) AND ("expires_at" > "starts_at")))),
    CONSTRAINT "premium_subscriptions_currency_check" CHECK (("currency" = 'TZS'::"text")),
    CONSTRAINT "premium_subscriptions_status_check" CHECK (("status" = ANY (ARRAY['pending_payment'::"text", 'active'::"text", 'expired'::"text", 'cancelled'::"text", 'suspended'::"text"])))
);


ALTER TABLE "public"."premium_subscriptions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_inventory_movements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" bigint,
    "seller_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "product_name" "text" NOT NULL,
    "movement_type" "text" NOT NULL,
    "quantity_change" integer NOT NULL,
    "stock_before" integer NOT NULL,
    "stock_after" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_inventory_movements_movement_type_check" CHECK (("movement_type" = ANY (ARRAY['initial_stock'::"text", 'stock_increase'::"text", 'stock_decrease'::"text", 'product_archived'::"text"])))
);


ALTER TABLE "public"."product_inventory_movements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_media" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" bigint NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "media_type" "text" DEFAULT 'image'::"text" NOT NULL,
    "media_url" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "cloudinary_public_id" "text",
    "media_bytes" bigint,
    "video_duration_seconds" numeric(8,2),
    CONSTRAINT "product_media_media_type_check" CHECK (("media_type" = ANY (ARRAY['image'::"text", 'video'::"text"]))),
    CONSTRAINT "product_media_media_url_check" CHECK (("length"("btrim"("media_url")) > 0)),
    CONSTRAINT "product_media_sort_order_check" CHECK ((("sort_order" >= 0) AND ("sort_order" <= 20))),
    CONSTRAINT "product_media_video_metadata_check" CHECK (((("media_type" = 'image'::"text") AND ("cloudinary_public_id" IS NULL) AND ("video_duration_seconds" IS NULL)) OR (("media_type" = 'video'::"text") AND ("cloudinary_public_id" IS NOT NULL) AND ("video_duration_seconds" IS NOT NULL) AND ("video_duration_seconds" > (0)::numeric) AND ("video_duration_seconds" <= (30)::numeric) AND (("media_bytes" IS NULL) OR ("media_bytes" > 0)))))
);


ALTER TABLE "public"."product_media" OWNER TO "postgres";


COMMENT ON TABLE "public"."product_media" IS 'Additional product gallery images. The legacy products.image_url remains the primary image and backward-compatible fallback.';



COMMENT ON COLUMN "public"."product_media"."cloudinary_public_id" IS 'Cloudinary asset public ID used for secure cleanup; video is stored after silent/size-optimized incoming transformation.';



COMMENT ON COLUMN "public"."product_media"."video_duration_seconds" IS 'Verified Cloudinary video duration in seconds; product videos are limited to 30 seconds.';



CREATE TABLE IF NOT EXISTS "public"."product_moderation_audit_logs" (
    "id" bigint NOT NULL,
    "product_id" bigint NOT NULL,
    "actor_user_id" "uuid" NOT NULL,
    "decision" "text" NOT NULL,
    "reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_moderation_audit_logs_decision_check" CHECK (("decision" = ANY (ARRAY['approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."product_moderation_audit_logs" OWNER TO "postgres";


ALTER TABLE "public"."product_moderation_audit_logs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."product_moderation_audit_logs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."product_price_offers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" bigint NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "original_price" numeric(14,2) NOT NULL,
    "offer_price" numeric(14,2) NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "starts_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ends_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_price_offers_check" CHECK ((("offer_price" > (0)::numeric) AND ("offer_price" < "original_price"))),
    CONSTRAINT "product_price_offers_original_price_check" CHECK (("original_price" > (0)::numeric)),
    CONSTRAINT "product_price_offers_valid_dates" CHECK ((("ends_at" IS NULL) OR ("ends_at" > "starts_at")))
);


ALTER TABLE "public"."product_price_offers" OWNER TO "postgres";


COMMENT ON TABLE "public"."product_price_offers" IS 'Seller-managed discounts. Public reads are limited to currently active offers; checkout validates all prices server-side.';



CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "description" "text",
    "price" numeric,
    "category" "text",
    "image_url" "text" DEFAULT '0'::"text",
    "stock" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true,
    "seller_id" "uuid",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "moderation_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "moderation_reason" "text",
    "moderation_checked_at" timestamp with time zone,
    "moderation_provider" "text",
    "archived_at" timestamp with time zone,
    "archived_by" "uuid",
    "truthfulness_confirmed" boolean DEFAULT false NOT NULL,
    "truthfulness_policy_version" "text",
    "truthfulness_accepted_at" timestamp with time zone,
    "truthfulness_accepted_by" "uuid",
    "quantity_unit" "text" DEFAULT 'piece'::"text" NOT NULL,
    CONSTRAINT "products_moderation_status_check" CHECK (("moderation_status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text", 'review'::"text"]))),
    CONSTRAINT "products_quantity_unit_check" CHECK (("quantity_unit" = ANY (ARRAY['piece'::"text", 'pair'::"text", 'dozen'::"text", 'kg'::"text", 'gram'::"text", 'litre'::"text", 'bag'::"text", 'crate'::"text", 'bunch'::"text", 'seedling'::"text", 'tree'::"text", 'ton'::"text"]))),
    CONSTRAINT "products_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'active'::"text", 'rejected'::"text"]))),
    CONSTRAINT "products_stock_nonnegative_check" CHECK (("stock" >= 0))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


COMMENT ON TABLE "public"."products" IS 'CELEB MARKET products';



COMMENT ON COLUMN "public"."products"."quantity_unit" IS 'Unit used to describe available stock for physical goods, including animals, plants and agricultural produce.';



ALTER TABLE "public"."products" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."products_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."selbu_ai_rate_limits" (
    "bucket_key" "text" NOT NULL,
    "window_started_at" timestamp with time zone NOT NULL,
    "request_count" integer NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "selbu_ai_rate_limits_request_count_check" CHECK (("request_count" >= 0))
);


ALTER TABLE "public"."selbu_ai_rate_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."selbu_wallet_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "currency" "text" DEFAULT 'TZS'::"text" NOT NULL,
    "balance" numeric(14,2) DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "selbu_wallet_accounts_balance_check" CHECK (("balance" >= (0)::numeric)),
    CONSTRAINT "selbu_wallet_accounts_currency_check" CHECK (("currency" = 'TZS'::"text"))
);


ALTER TABLE "public"."selbu_wallet_accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."selbu_wallet_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "wallet_account_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "payment_transaction_id" "uuid" NOT NULL,
    "refund_request_id" "uuid" NOT NULL,
    "transaction_type" "text" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "currency" "text" DEFAULT 'TZS'::"text" NOT NULL,
    "balance_after" numeric(14,2) NOT NULL,
    "description" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "selbu_wallet_transactions_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "selbu_wallet_transactions_balance_after_check" CHECK (("balance_after" >= (0)::numeric)),
    CONSTRAINT "selbu_wallet_transactions_currency_check" CHECK (("currency" = 'TZS'::"text")),
    CONSTRAINT "selbu_wallet_transactions_transaction_type_check" CHECK (("transaction_type" = 'refund_credit'::"text"))
);


ALTER TABLE "public"."selbu_wallet_transactions" OWNER TO "postgres";


COMMENT ON TABLE "public"."selbu_wallet_transactions" IS 'Append-only SELBU Wallet ledger. A wallet credit is an internal marketplace liability, not a mobile-money transfer.';



CREATE TABLE IF NOT EXISTS "public"."seller_applications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "business_name" "text" NOT NULL,
    "phone" "text",
    "business_description" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "seller_applications_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."seller_applications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."seller_delivery_data_access_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "buyer_id" "uuid",
    "accessed_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."seller_delivery_data_access_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."seller_payment_methods" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "method_type" "text" NOT NULL,
    "provider" "text" NOT NULL,
    "account_number_ciphertext" "bytea" NOT NULL,
    "account_last4" "text" NOT NULL,
    "account_holder_name" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "is_primary" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "seller_payment_methods_account_holder_name_check" CHECK ((("length"(TRIM(BOTH FROM "account_holder_name")) >= 2) AND ("length"(TRIM(BOTH FROM "account_holder_name")) <= 120))),
    CONSTRAINT "seller_payment_methods_account_last4_check" CHECK ((("length"("account_last4") >= 2) AND ("length"("account_last4") <= 4))),
    CONSTRAINT "seller_payment_methods_method_type_check" CHECK (("method_type" = ANY (ARRAY['mobile_money'::"text", 'lipa_namba'::"text", 'bank_account'::"text"]))),
    CONSTRAINT "seller_payment_methods_provider_check" CHECK ((("length"(TRIM(BOTH FROM "provider")) >= 2) AND ("length"(TRIM(BOTH FROM "provider")) <= 100)))
);


ALTER TABLE "public"."seller_payment_methods" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."seller_payout_eligibility" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "gross_amount" numeric(14,2) NOT NULL,
    "commission_amount" numeric(14,2) NOT NULL,
    "net_amount" numeric(14,2) NOT NULL,
    "eligibility_status" "text" DEFAULT 'awaiting_financial_review'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "hold_reason" "text",
    "evaluated_at" timestamp with time zone,
    CONSTRAINT "seller_payout_eligibility_commission_amount_check" CHECK (("commission_amount" >= (0)::numeric)),
    CONSTRAINT "seller_payout_eligibility_eligibility_status_check" CHECK (("eligibility_status" = ANY (ARRAY['awaiting_financial_review'::"text", 'on_hold'::"text", 'eligible'::"text", 'queued'::"text", 'processing'::"text", 'paid'::"text", 'failed'::"text"]))),
    CONSTRAINT "seller_payout_eligibility_gross_amount_check" CHECK (("gross_amount" >= (0)::numeric)),
    CONSTRAINT "seller_payout_eligibility_net_amount_check" CHECK (("net_amount" >= (0)::numeric))
);


ALTER TABLE "public"."seller_payout_eligibility" OWNER TO "postgres";


COMMENT ON COLUMN "public"."seller_payout_eligibility"."eligibility_status" IS 'Operational payout state only. paid must only be set after a real, verified payout transfer.';



CREATE TABLE IF NOT EXISTS "public"."seller_product_truthfulness_declarations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" bigint NOT NULL,
    "seller_id" "uuid" NOT NULL,
    "policy_version" "text" NOT NULL,
    "accepted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "product_snapshot" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."seller_product_truthfulness_declarations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."service_booking_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "booking_id" "uuid" NOT NULL,
    "sender_id" "uuid",
    "message" "text" NOT NULL,
    "is_system" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "service_booking_messages_message_check" CHECK ((("length"("btrim"("message")) >= 1) AND ("length"("btrim"("message")) <= 2000)))
);


ALTER TABLE "public"."service_booking_messages" OWNER TO "postgres";


COMMENT ON TABLE "public"."service_booking_messages" IS 'Service chat is visible and writable only to buyer/provider after verified payment, and is hidden/closed after buyer receipt.';



CREATE TABLE IF NOT EXISTS "public"."service_booking_private" (
    "booking_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "buyer_phone" "text" NOT NULL,
    CONSTRAINT "service_booking_private_buyer_phone_check" CHECK ((("length"("btrim"("buyer_phone")) >= 7) AND ("length"("btrim"("buyer_phone")) <= 40)))
);


ALTER TABLE "public"."service_booking_private" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."service_bookings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "service_id" "uuid" NOT NULL,
    "buyer_id" "uuid" NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "scheduled_at" timestamp with time zone NOT NULL,
    "buyer_notes" "text",
    "service_price_snapshot" numeric(12,2) NOT NULL,
    "advance_amount_snapshot" numeric(12,2) NOT NULL,
    "status" "text" DEFAULT 'pending_provider_approval'::"text" NOT NULL,
    "payment_status" "text" DEFAULT 'unpaid'::"text" NOT NULL,
    "payment_reference" "text",
    "provider_approved_at" timestamp with time zone,
    "paid_at" timestamp with time zone,
    "buyer_received_at" timestamp with time zone,
    "refund_requested_at" timestamp with time zone,
    "payout_eligible_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "service_bookings_buyer_notes_check" CHECK ((("buyer_notes" IS NULL) OR ("length"("buyer_notes") <= 1000))),
    CONSTRAINT "service_bookings_check" CHECK ((("advance_amount_snapshot" > (0)::numeric) AND ("advance_amount_snapshot" <= "service_price_snapshot"))),
    CONSTRAINT "service_bookings_check1" CHECK (("buyer_id" <> "provider_id")),
    CONSTRAINT "service_bookings_payment_status_check" CHECK (("payment_status" = ANY (ARRAY['unpaid'::"text", 'pending'::"text", 'paid'::"text", 'refunded'::"text"]))),
    CONSTRAINT "service_bookings_service_price_snapshot_check" CHECK (("service_price_snapshot" > (0)::numeric)),
    CONSTRAINT "service_bookings_status_check" CHECK (("status" = ANY (ARRAY['pending_provider_approval'::"text", 'awaiting_payment'::"text", 'paid'::"text", 'in_progress'::"text", 'completed'::"text", 'cancelled'::"text", 'disputed'::"text", 'refunded'::"text"])))
);


ALTER TABLE "public"."service_bookings" OWNER TO "postgres";


COMMENT ON TABLE "public"."service_bookings" IS 'Service booking requests. Payment confirmation is restricted to service_role after a verified provider webhook; payout_eligible_at is not a money transfer.';



CREATE TABLE IF NOT EXISTS "public"."support_access_audit_logs" (
    "id" bigint NOT NULL,
    "actor_user_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "request_id" "uuid",
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "support_access_audit_logs_action_check" CHECK (("action" = ANY (ARRAY['list_requests'::"text", 'view_request_detail'::"text", 'update_request_status'::"text", 'claim_request'::"text", 'assign_ticket'::"text", 'add_internal_note'::"text", 'send_customer_reply'::"text", 'customer_reply'::"text", 'escalate_ticket'::"text", 'list_team'::"text", 'update_ticket_fields'::"text", 'lookup_order'::"text", 'reveal_order_contacts'::"text", 'view_analytics'::"text", 'record_inbound_request'::"text"])))
);


ALTER TABLE "public"."support_access_audit_logs" OWNER TO "postgres";


ALTER TABLE "public"."support_access_audit_logs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."support_access_audit_logs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."support_staff_memberships" (
    "user_id" "uuid" NOT NULL,
    "role" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "department" "text" DEFAULT 'general'::"text" NOT NULL,
    "permissions" "jsonb" DEFAULT '{"actions": []}'::"jsonb" NOT NULL,
    CONSTRAINT "support_staff_memberships_department_check" CHECK (("department" = ANY (ARRAY['general'::"text", 'orders'::"text", 'payments'::"text", 'delivery'::"text", 'refunds'::"text", 'seller_support'::"text", 'account_security'::"text", 'technical'::"text"]))),
    CONSTRAINT "support_staff_memberships_permissions_object_check" CHECK (("jsonb_typeof"("permissions") = 'object'::"text")),
    CONSTRAINT "support_staff_memberships_role_check" CHECK (("role" = ANY (ARRAY['agent'::"text", 'senior_agent'::"text", 'supervisor'::"text", 'support_admin'::"text"])))
);


ALTER TABLE "public"."support_staff_memberships" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."support_ticket_assignments" (
    "request_id" "uuid" NOT NULL,
    "assigned_to" "uuid" NOT NULL,
    "assigned_by" "uuid" NOT NULL,
    "assigned_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."support_ticket_assignments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."support_ticket_internal_notes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_id" "uuid" NOT NULL,
    "author_user_id" "uuid" NOT NULL,
    "body" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "support_ticket_internal_notes_body_check" CHECK ((("char_length"("btrim"("body")) >= 1) AND ("char_length"("btrim"("body")) <= 10000)))
);


ALTER TABLE "public"."support_ticket_internal_notes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."support_ticket_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_id" "uuid" NOT NULL,
    "sender_user_id" "uuid" NOT NULL,
    "sender_kind" "text" NOT NULL,
    "body" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "support_ticket_messages_body_check" CHECK ((("char_length"("btrim"("body")) >= 1) AND ("char_length"("btrim"("body")) <= 10000))),
    CONSTRAINT "support_ticket_messages_sender_kind_check" CHECK (("sender_kind" = ANY (ARRAY['customer'::"text", 'staff'::"text"])))
);


ALTER TABLE "public"."support_ticket_messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_account_preferences" (
    "user_id" "uuid" NOT NULL,
    "active_mode" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_account_preferences_active_mode_check" CHECK (("active_mode" = ANY (ARRAY['buyer'::"text", 'seller'::"text"])))
);


ALTER TABLE "public"."user_account_preferences" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_account_role_events" (
    "id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "actor_user_id" "uuid",
    "role" "text" NOT NULL,
    "action" "text" NOT NULL,
    "source" "text" NOT NULL,
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_account_role_events_action_check" CHECK (("action" = ANY (ARRAY['granted'::"text", 'reactivated'::"text", 'deactivated'::"text"]))),
    CONSTRAINT "user_account_role_events_role_check" CHECK (("role" = ANY (ARRAY['buyer'::"text", 'seller'::"text"])))
);


ALTER TABLE "public"."user_account_role_events" OWNER TO "postgres";


ALTER TABLE "public"."user_account_role_events" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."user_account_role_events_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."user_account_roles" (
    "user_id" "uuid" NOT NULL,
    "role" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "granted_by" "uuid",
    "grant_source" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deactivated_at" timestamp with time zone,
    CONSTRAINT "user_account_roles_check" CHECK ((("is_active" AND ("deactivated_at" IS NULL)) OR ((NOT "is_active") AND ("deactivated_at" IS NOT NULL)))),
    CONSTRAINT "user_account_roles_grant_source_check" CHECK (("grant_source" = ANY (ARRAY['signup'::"text", 'self_activation'::"text", 'seller_approval'::"text", 'migration'::"text", 'seller_deactivation'::"text"]))),
    CONSTRAINT "user_account_roles_role_check" CHECK (("role" = ANY (ARRAY['buyer'::"text", 'seller'::"text"])))
);


ALTER TABLE "public"."user_account_roles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_cart_items" (
    "id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "product_id" bigint NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_cart_items_quantity_check" CHECK ((("quantity" >= 1) AND ("quantity" <= 99)))
);


ALTER TABLE "public"."user_cart_items" OWNER TO "postgres";


COMMENT ON TABLE "public"."user_cart_items" IS 'Persistent private cart rows scoped to auth.uid(); stores product IDs and quantities, never trusted prices.';



ALTER TABLE "public"."user_cart_items" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."user_cart_items_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



ALTER TABLE ONLY "public"."auth_provider_settings"
    ADD CONSTRAINT "auth_provider_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."buyer_delivery_confirmation_credentials"
    ADD CONSTRAINT "buyer_delivery_confirmation_credentials_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."buyer_delivery_confirmation_requests"
    ADD CONSTRAINT "buyer_delivery_confirmation_reques_buyer_id_idempotency_key_key" UNIQUE ("buyer_id", "idempotency_key");



ALTER TABLE ONLY "public"."buyer_delivery_confirmation_requests"
    ADD CONSTRAINT "buyer_delivery_confirmation_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."buyer_wishlist"
    ADD CONSTRAINT "buyer_wishlist_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."buyer_wishlist"
    ADD CONSTRAINT "buyer_wishlist_user_product_unique" UNIQUE ("user_id", "product_id");



ALTER TABLE ONLY "public"."customer_addresses"
    ADD CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customer_feedback"
    ADD CONSTRAINT "customer_feedback_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customer_support_requests"
    ADD CONSTRAINT "customer_support_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customer_support_requests"
    ADD CONSTRAINT "customer_support_requests_reference_number_key" UNIQUE ("reference_number");



ALTER TABLE ONLY "public"."marketplace_admins"
    ADD CONSTRAINT "marketplace_admins_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."marketplace_commission_tiers"
    ADD CONSTRAINT "marketplace_commission_tiers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marketplace_order_events"
    ADD CONSTRAINT "marketplace_order_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marketplace_payment_receipts"
    ADD CONSTRAINT "marketplace_payment_receipts_order_id_key" UNIQUE ("order_id");



ALTER TABLE ONLY "public"."marketplace_payment_receipts"
    ADD CONSTRAINT "marketplace_payment_receipts_payment_transaction_id_key" UNIQUE ("payment_transaction_id");



ALTER TABLE ONLY "public"."marketplace_payment_receipts"
    ADD CONSTRAINT "marketplace_payment_receipts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marketplace_payment_receipts"
    ADD CONSTRAINT "marketplace_payment_receipts_receipt_number_key" UNIQUE ("receipt_number");



ALTER TABLE ONLY "public"."marketplace_payment_transactions"
    ADD CONSTRAINT "marketplace_payment_transacti_provider_transaction_referenc_key" UNIQUE ("provider_transaction_reference");



ALTER TABLE ONLY "public"."marketplace_payment_transactions"
    ADD CONSTRAINT "marketplace_payment_transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marketplace_refund_transactions"
    ADD CONSTRAINT "marketplace_refund_transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marketplace_refund_transactions"
    ADD CONSTRAINT "marketplace_refund_transactions_provider_refund_reference_key" UNIQUE ("provider_refund_reference");



ALTER TABLE ONLY "public"."marketplace_seller_sub_orders"
    ADD CONSTRAINT "marketplace_seller_sub_orders_order_id_seller_id_key" UNIQUE ("order_id", "seller_id");



ALTER TABLE ONLY "public"."marketplace_seller_sub_orders"
    ADD CONSTRAINT "marketplace_seller_sub_orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marketplace_seller_sub_orders"
    ADD CONSTRAINT "marketplace_seller_sub_orders_sub_order_number_key" UNIQUE ("sub_order_number");



ALTER TABLE ONLY "public"."marketplace_service_media"
    ADD CONSTRAINT "marketplace_service_media_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."marketplace_service_media"
    ADD CONSTRAINT "marketplace_service_media_service_id_media_url_key" UNIQUE ("service_id", "media_url");



ALTER TABLE ONLY "public"."marketplace_service_private"
    ADD CONSTRAINT "marketplace_service_private_pkey" PRIMARY KEY ("service_id");



ALTER TABLE ONLY "public"."marketplace_services"
    ADD CONSTRAINT "marketplace_services_pkey" PRIMARY KEY ("id");


ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_cancellation_request_history"
    ADD CONSTRAINT "order_cancellation_request_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_cancellation_requests"
    ADD CONSTRAINT "order_cancellation_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_cancellation_requests"
    ADD CONSTRAINT "order_cancellation_requests_request_reference_key" UNIQUE ("request_reference");



ALTER TABLE ONLY "public"."order_item_refund_request_history"
    ADD CONSTRAINT "order_item_refund_request_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_item_refund_requests"
    ADD CONSTRAINT "order_item_refund_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_item_refund_requests"
    ADD CONSTRAINT "order_item_refund_requests_request_reference_key" UNIQUE ("request_reference");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_status_history"
    ADD CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_order_number_key" UNIQUE ("order_number");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."platform_account_access"
    ADD CONSTRAINT "platform_account_access_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."platform_staff_audit_logs"
    ADD CONSTRAINT "platform_staff_audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."platform_staff_invitations"
    ADD CONSTRAINT "platform_staff_invitations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."platform_super_admins"
    ADD CONSTRAINT "platform_super_admins_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."premium_subscription_events"
    ADD CONSTRAINT "premium_subscription_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."premium_subscription_payments"
    ADD CONSTRAINT "premium_subscription_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."premium_subscription_payments"
    ADD CONSTRAINT "premium_subscription_payments_provider_transaction_referenc_key" UNIQUE ("provider_transaction_reference");



ALTER TABLE ONLY "public"."premium_subscriptions"
    ADD CONSTRAINT "premium_subscriptions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."premium_subscriptions"
    ADD CONSTRAINT "premium_subscriptions_seller_id_key" UNIQUE ("seller_id");



ALTER TABLE ONLY "public"."product_inventory_movements"
    ADD CONSTRAINT "product_inventory_movements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_media"
    ADD CONSTRAINT "product_media_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_media"
    ADD CONSTRAINT "product_media_unique_url" UNIQUE ("product_id", "media_url");



ALTER TABLE ONLY "public"."product_moderation_audit_logs"
    ADD CONSTRAINT "product_moderation_audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_price_offers"
    ADD CONSTRAINT "product_price_offers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_price_offers"
    ADD CONSTRAINT "product_price_offers_product_id_key" UNIQUE ("product_id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."selbu_ai_rate_limits"
    ADD CONSTRAINT "selbu_ai_rate_limits_pkey" PRIMARY KEY ("bucket_key");



ALTER TABLE ONLY "public"."selbu_wallet_accounts"
    ADD CONSTRAINT "selbu_wallet_accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."selbu_wallet_accounts"
    ADD CONSTRAINT "selbu_wallet_accounts_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."selbu_wallet_transactions"
    ADD CONSTRAINT "selbu_wallet_transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."selbu_wallet_transactions"
    ADD CONSTRAINT "selbu_wallet_transactions_refund_request_id_key" UNIQUE ("refund_request_id");



ALTER TABLE ONLY "public"."seller_applications"
    ADD CONSTRAINT "seller_applications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."seller_applications"
    ADD CONSTRAINT "seller_applications_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."seller_delivery_data_access_logs"
    ADD CONSTRAINT "seller_delivery_data_access_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."seller_payment_methods"
    ADD CONSTRAINT "seller_payment_methods_one_type_per_seller" UNIQUE ("seller_id", "method_type");



ALTER TABLE ONLY "public"."seller_payment_methods"
    ADD CONSTRAINT "seller_payment_methods_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."seller_payout_eligibility"
    ADD CONSTRAINT "seller_payout_eligibility_order_item_id_key" UNIQUE ("order_item_id");



ALTER TABLE ONLY "public"."seller_payout_eligibility"
    ADD CONSTRAINT "seller_payout_eligibility_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."seller_product_truthfulness_declarations"
    ADD CONSTRAINT "seller_product_truthfulness_declarations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."service_booking_messages"
    ADD CONSTRAINT "service_booking_messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."service_booking_private"
    ADD CONSTRAINT "service_booking_private_pkey" PRIMARY KEY ("booking_id");



ALTER TABLE ONLY "public"."service_bookings"
    ADD CONSTRAINT "service_bookings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."support_access_audit_logs"
    ADD CONSTRAINT "support_access_audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."support_staff_memberships"
    ADD CONSTRAINT "support_staff_memberships_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."support_ticket_assignments"
    ADD CONSTRAINT "support_ticket_assignments_pkey" PRIMARY KEY ("request_id");



ALTER TABLE ONLY "public"."support_ticket_internal_notes"
    ADD CONSTRAINT "support_ticket_internal_notes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."support_ticket_messages"
    ADD CONSTRAINT "support_ticket_messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_account_preferences"
    ADD CONSTRAINT "user_account_preferences_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."user_account_role_events"
    ADD CONSTRAINT "user_account_role_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_account_roles"
    ADD CONSTRAINT "user_account_roles_pkey" PRIMARY KEY ("user_id", "role");



ALTER TABLE ONLY "public"."user_cart_items"
    ADD CONSTRAINT "user_cart_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_cart_items"
    ADD CONSTRAINT "user_cart_items_user_product_unique" UNIQUE ("user_id", "product_id");



CREATE INDEX "buyer_wishlist_user_id_idx" ON "public"."buyer_wishlist" USING "btree" ("user_id");



CREATE UNIQUE INDEX "customer_addresses_one_default_idx" ON "public"."customer_addresses" USING "btree" ("user_id") WHERE ("is_default" = true);



CREATE INDEX "customer_addresses_user_id_idx" ON "public"."customer_addresses" USING "btree" ("user_id");



CREATE INDEX "customer_feedback_user_created_idx" ON "public"."customer_feedback" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "customer_support_requests_channel_created_idx" ON "public"."customer_support_requests" USING "btree" ("channel", "created_at" DESC);



CREATE INDEX "customer_support_requests_dashboard_idx" ON "public"."customer_support_requests" USING "btree" ("status", "priority", "created_at" DESC);



CREATE INDEX "customer_support_requests_department_idx" ON "public"."customer_support_requests" USING "btree" ("department", "created_at" DESC);



CREATE INDEX "customer_support_requests_order_item_idx" ON "public"."customer_support_requests" USING "btree" ("order_item_id") WHERE ("order_item_id" IS NOT NULL);



CREATE INDEX "customer_support_requests_order_number_idx" ON "public"."customer_support_requests" USING "btree" ("order_number", "created_at" DESC);



CREATE INDEX "customer_support_requests_user_created_idx" ON "public"."customer_support_requests" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_notifications_user_created" ON "public"."notifications" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_notifications_user_unread" ON "public"."notifications" USING "btree" ("user_id", "is_read") WHERE ("is_read" = false);



CREATE INDEX "idx_order_history_item_created" ON "public"."order_status_history" USING "btree" ("order_item_id", "created_at" DESC);



CREATE INDEX "idx_order_items_status" ON "public"."order_items" USING "btree" ("status");



CREATE INDEX "marketplace_order_events_item_created_idx" ON "public"."marketplace_order_events" USING "btree" ("order_item_id", "created_at" DESC) WHERE ("order_item_id" IS NOT NULL);



CREATE INDEX "marketplace_order_events_order_created_idx" ON "public"."marketplace_order_events" USING "btree" ("order_id", "created_at" DESC);



CREATE INDEX "marketplace_order_events_type_created_idx" ON "public"."marketplace_order_events" USING "btree" ("event_type", "created_at" DESC);



CREATE INDEX "marketplace_payment_receipts_buyer_generated_idx" ON "public"."marketplace_payment_receipts" USING "btree" ("buyer_id", "generated_at" DESC);



CREATE INDEX "marketplace_payment_transactions_buyer_created_idx" ON "public"."marketplace_payment_transactions" USING "btree" ("buyer_id", "created_at" DESC);



CREATE INDEX "marketplace_refund_transactions_buyer_created_idx" ON "public"."marketplace_refund_transactions" USING "btree" ("buyer_id", "created_at" DESC);



CREATE INDEX "marketplace_seller_sub_orders_order_idx" ON "public"."marketplace_seller_sub_orders" USING "btree" ("order_id");



CREATE INDEX "marketplace_seller_sub_orders_seller_created_idx" ON "public"."marketplace_seller_sub_orders" USING "btree" ("seller_id", "created_at" DESC);



CREATE INDEX "marketplace_service_media_order_idx" ON "public"."marketplace_service_media" USING "btree" ("service_id", "sort_order", "created_at");



CREATE INDEX "marketplace_services_provider_idx" ON "public"."marketplace_services" USING "btree" ("provider_id", "created_at" DESC);



CREATE INDEX "marketplace_services_public_idx" ON "public"."marketplace_services" USING "btree" ("service_category", "created_at" DESC) WHERE (("status" = 'approved'::"text") AND ("is_active" = true));



CREATE INDEX "order_cancellation_buyer_created_idx" ON "public"."order_cancellation_requests" USING "btree" ("buyer_id", "created_at" DESC);



CREATE INDEX "order_cancellation_item_created_idx" ON "public"."order_cancellation_requests" USING "btree" ("order_item_id", "created_at" DESC) WHERE ("order_item_id" IS NOT NULL);



CREATE UNIQUE INDEX "order_cancellation_one_open_request_idx" ON "public"."order_cancellation_requests" USING "btree" ("order_id") WHERE ("request_status" = ANY (ARRAY['auto_approved_refund_pending'::"text", 'under_review'::"text", 'return_refund_required'::"text", 'approved_refund_pending'::"text", 'refund_processing'::"text"]));



CREATE INDEX "order_item_refund_history_request_created_idx" ON "public"."order_item_refund_request_history" USING "btree" ("request_id", "created_at");



CREATE UNIQUE INDEX "order_item_refund_one_nonrejected_idx" ON "public"."order_item_refund_requests" USING "btree" ("order_item_id") WHERE ("request_status" <> 'rejected'::"text");



CREATE INDEX "order_item_refund_requests_buyer_created_idx" ON "public"."order_item_refund_requests" USING "btree" ("buyer_id", "created_at" DESC);



CREATE INDEX "order_item_refund_requests_due_idx" ON "public"."order_item_refund_requests" USING "btree" ("auto_process_at") WHERE ("request_status" = 'countdown_active'::"text");



CREATE INDEX "order_item_refund_requests_item_created_idx" ON "public"."order_item_refund_requests" USING "btree" ("order_item_id", "created_at" DESC);



CREATE UNIQUE INDEX "orders_buyer_checkout_idempotency_uidx" ON "public"."orders" USING "btree" ("buyer_id", "checkout_idempotency_key") WHERE ("checkout_idempotency_key" IS NOT NULL);



CREATE INDEX "orders_pending_payment_expiry_idx" ON "public"."orders" USING "btree" ("payment_expires_at") WHERE ("status" = 'pending'::"text");



CREATE INDEX "platform_staff_invitations_pending_email_idx" ON "public"."platform_staff_invitations" USING "btree" ("email", "expires_at") WHERE (("accepted_at" IS NULL) AND ("revoked_at" IS NULL));



CREATE INDEX "premium_subscription_events_seller_created_idx" ON "public"."premium_subscription_events" USING "btree" ("seller_id", "created_at" DESC);



CREATE INDEX "premium_subscription_payments_seller_created_idx" ON "public"."premium_subscription_payments" USING "btree" ("seller_id", "created_at" DESC);



CREATE INDEX "premium_subscriptions_status_expiry_idx" ON "public"."premium_subscriptions" USING "btree" ("status", "expires_at" DESC);



CREATE INDEX "product_inventory_movements_product_created_idx" ON "public"."product_inventory_movements" USING "btree" ("product_id", "created_at" DESC);



CREATE INDEX "product_inventory_movements_seller_created_idx" ON "public"."product_inventory_movements" USING "btree" ("seller_id", "created_at" DESC);



CREATE INDEX "product_media_product_order_idx" ON "public"."product_media" USING "btree" ("product_id", "sort_order", "created_at");



CREATE INDEX "product_moderation_audit_product_created_idx" ON "public"."product_moderation_audit_logs" USING "btree" ("product_id", "created_at" DESC);



CREATE INDEX "product_price_offers_active_dates_idx" ON "public"."product_price_offers" USING "btree" ("is_active", "starts_at", "ends_at");



CREATE INDEX "product_price_offers_active_product_idx" ON "public"."product_price_offers" USING "btree" ("product_id", "starts_at" DESC, "ends_at") WHERE ("is_active" = true);



CREATE INDEX "products_moderation_status_idx" ON "public"."products" USING "btree" ("moderation_status");



CREATE INDEX "products_public_catalog_category_created_idx" ON "public"."products" USING "btree" ("category", "created_at" DESC, "id" DESC) WHERE (("is_active" = true) AND ("status" = 'active'::"text") AND ("moderation_status" = 'approved'::"text") AND ("stock" > 0));



CREATE INDEX "products_public_catalog_created_idx" ON "public"."products" USING "btree" ("created_at" DESC, "id" DESC) WHERE (("is_active" = true) AND ("status" = 'active'::"text") AND ("moderation_status" = 'approved'::"text") AND ("stock" > 0));



CREATE INDEX "products_seller_id_idx" ON "public"."products" USING "btree" ("seller_id");



CREATE INDEX "selbu_ai_rate_limits_updated_idx" ON "public"."selbu_ai_rate_limits" USING "btree" ("updated_at");



CREATE INDEX "selbu_wallet_transactions_payment_idx" ON "public"."selbu_wallet_transactions" USING "btree" ("payment_transaction_id", "created_at");



CREATE INDEX "selbu_wallet_transactions_user_created_idx" ON "public"."selbu_wallet_transactions" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "seller_delivery_access_seller_created_idx" ON "public"."seller_delivery_data_access_logs" USING "btree" ("seller_id", "accessed_at" DESC);



CREATE UNIQUE INDEX "seller_payment_methods_one_primary_idx" ON "public"."seller_payment_methods" USING "btree" ("seller_id") WHERE ("is_primary" = true);



CREATE INDEX "seller_payment_methods_seller_idx" ON "public"."seller_payment_methods" USING "btree" ("seller_id", "method_type");



CREATE INDEX "seller_payout_eligibility_seller_created_idx" ON "public"."seller_payout_eligibility" USING "btree" ("seller_id", "created_at" DESC);



CREATE INDEX "seller_product_declarations_product_created_idx" ON "public"."seller_product_truthfulness_declarations" USING "btree" ("product_id", "created_at" DESC);



CREATE INDEX "seller_product_declarations_seller_created_idx" ON "public"."seller_product_truthfulness_declarations" USING "btree" ("seller_id", "created_at" DESC);



CREATE INDEX "service_booking_messages_timeline_idx" ON "public"."service_booking_messages" USING "btree" ("booking_id", "created_at", "id");



CREATE INDEX "service_bookings_buyer_created_idx" ON "public"."service_bookings" USING "btree" ("buyer_id", "created_at" DESC);



CREATE UNIQUE INDEX "service_bookings_payment_reference_uidx" ON "public"."service_bookings" USING "btree" ("payment_reference") WHERE ("payment_reference" IS NOT NULL);



CREATE INDEX "service_bookings_provider_created_idx" ON "public"."service_bookings" USING "btree" ("provider_id", "created_at" DESC);



CREATE UNIQUE INDEX "service_bookings_provider_slot_active_uidx" ON "public"."service_bookings" USING "btree" ("provider_id", "scheduled_at") WHERE ("status" = ANY (ARRAY['pending_provider_approval'::"text", 'awaiting_payment'::"text", 'paid'::"text", 'in_progress'::"text"]));



CREATE INDEX "support_ticket_internal_notes_request_created_idx" ON "public"."support_ticket_internal_notes" USING "btree" ("request_id", "created_at");



CREATE INDEX "support_ticket_messages_request_created_idx" ON "public"."support_ticket_messages" USING "btree" ("request_id", "created_at");



CREATE INDEX "user_account_role_events_user_created_idx" ON "public"."user_account_role_events" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "user_account_roles_active_role_idx" ON "public"."user_account_roles" USING "btree" ("role", "user_id") WHERE ("is_active" = true);



CREATE INDEX "user_cart_items_user_updated_idx" ON "public"."user_cart_items" USING "btree" ("user_id", "updated_at" DESC);



CREATE OR REPLACE TRIGGER "cancellation_requests_refresh_payout_holds" AFTER INSERT OR UPDATE OF "request_status", "order_item_id" ON "public"."order_cancellation_requests" FOR EACH ROW EXECUTE FUNCTION "public"."refresh_payout_holds_from_cancellation_request"();



CREATE OR REPLACE TRIGGER "customer_addresses_updated_at" BEFORE UPDATE ON "public"."customer_addresses" FOR EACH ROW EXECUTE FUNCTION "public"."set_customer_account_updated_at"();



CREATE OR REPLACE TRIGGER "customer_care_ticket_sla_trigger" BEFORE INSERT OR UPDATE ON "public"."customer_support_requests" FOR EACH ROW EXECUTE FUNCTION "public"."customer_care_set_ticket_sla"();



CREATE OR REPLACE TRIGGER "customer_care_validate_ticket_order_link_trigger" BEFORE INSERT OR UPDATE OF "user_id", "category", "order_number", "order_item_id", "channel" ON "public"."customer_support_requests" FOR EACH ROW EXECUTE FUNCTION "public"."customer_care_validate_ticket_order_link_v1"();



CREATE OR REPLACE TRIGGER "customer_support_requests_updated_at" BEFORE UPDATE ON "public"."customer_support_requests" FOR EACH ROW EXECUTE FUNCTION "public"."set_customer_account_updated_at"();



CREATE OR REPLACE TRIGGER "disable_expired_premium_payout_methods" AFTER UPDATE OF "status", "expires_at" ON "public"."premium_subscriptions" FOR EACH ROW EXECUTE FUNCTION "private"."disable_expired_premium_payout_methods"();



CREATE OR REPLACE TRIGGER "item_refund_requests_refresh_payout_holds" AFTER INSERT OR UPDATE OF "request_status" ON "public"."order_item_refund_requests" FOR EACH ROW EXECUTE FUNCTION "public"."refresh_payout_holds_from_item_refund_request"();



CREATE OR REPLACE TRIGGER "marketplace_ensure_seller_sub_order_trigger" AFTER INSERT ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "public"."marketplace_ensure_seller_sub_order_v1"();



CREATE OR REPLACE TRIGGER "marketplace_payment_capture_event" AFTER INSERT ON "public"."marketplace_payment_transactions" FOR EACH ROW EXECUTE FUNCTION "public"."capture_marketplace_payment_insert_event"();



CREATE OR REPLACE TRIGGER "marketplace_refund_capture_event" AFTER INSERT ON "public"."marketplace_refund_transactions" FOR EACH ROW EXECUTE FUNCTION "public"."capture_marketplace_refund_insert_event"();



CREATE OR REPLACE TRIGGER "order_items_cancellation_fulfillment_guard" BEFORE UPDATE OF "status" ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "public"."guard_seller_fulfillment_during_cancellation"();



CREATE OR REPLACE TRIGGER "order_items_capture_lifecycle_event" AFTER UPDATE OF "status" ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "public"."capture_marketplace_order_item_status_event"();



CREATE OR REPLACE TRIGGER "order_items_guard_item_refund_fulfillment" BEFORE UPDATE OF "status" ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "public"."guard_fulfillment_during_item_refund_countdown"();



CREATE OR REPLACE TRIGGER "order_items_stamp_lifecycle_fields" BEFORE UPDATE OF "status" ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_order_item_lifecycle_fields"();



CREATE OR REPLACE TRIGGER "orders_capture_lifecycle_event" AFTER UPDATE OF "status" ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."capture_marketplace_order_status_event"();



CREATE OR REPLACE TRIGGER "payout_eligibility_refresh_hold" AFTER INSERT ON "public"."seller_payout_eligibility" FOR EACH ROW EXECUTE FUNCTION "public"."refresh_payout_hold_after_eligibility_insert"();



CREATE OR REPLACE TRIGGER "products_inventory_movement_audit" AFTER INSERT OR UPDATE OF "stock", "archived_at" ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."record_product_inventory_movement"();



CREATE OR REPLACE TRIGGER "selbu_guard_product_listing" BEFORE INSERT OR UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_guard_product_listing"();



CREATE OR REPLACE TRIGGER "selbu_prevent_service_provider_self_approval" BEFORE INSERT OR UPDATE ON "public"."marketplace_services" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_prevent_service_provider_self_approval"();



CREATE OR REPLACE TRIGGER "selbu_record_product_truthfulness_declaration" AFTER INSERT OR UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_record_product_truthfulness_declaration"();



CREATE OR REPLACE TRIGGER "selbu_require_active_seller_for_order_item" BEFORE INSERT ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_require_active_seller_for_order_item_v1"();



CREATE OR REPLACE TRIGGER "selbu_require_active_seller_role_for_product_write" BEFORE INSERT OR DELETE OR UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_require_active_seller_role_for_product_write_v1"();



CREATE OR REPLACE TRIGGER "selbu_require_active_seller_role_for_service_write" BEFORE INSERT OR DELETE OR UPDATE ON "public"."marketplace_services" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_require_active_seller_role_for_service_write_v1"();



CREATE OR REPLACE TRIGGER "selbu_require_buyer_role_for_order" BEFORE INSERT ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_require_buyer_role_for_order_v1"();



CREATE OR REPLACE TRIGGER "selbu_require_buyer_role_for_service_booking" BEFORE INSERT ON "public"."service_bookings" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_require_buyer_role_for_service_booking_v1"();



CREATE OR REPLACE TRIGGER "selbu_sync_approved_seller_role" AFTER INSERT OR UPDATE OF "status" ON "public"."seller_applications" FOR EACH ROW EXECUTE FUNCTION "public"."selbu_sync_approved_seller_role_v1"();



CREATE OR REPLACE TRIGGER "seller_payout_eligibility_capture_event" AFTER INSERT OR UPDATE OF "eligibility_status" ON "public"."seller_payout_eligibility" FOR EACH ROW EXECUTE FUNCTION "public"."capture_seller_payout_eligibility_event"();



CREATE OR REPLACE TRIGGER "user_cart_items_set_updated_at" BEFORE UPDATE ON "public"."user_cart_items" FOR EACH ROW EXECUTE FUNCTION "public"."set_user_cart_item_updated_at"();



CREATE OR REPLACE TRIGGER "verified_refunds_refresh_payout_holds" AFTER INSERT ON "public"."marketplace_refund_transactions" FOR EACH ROW EXECUTE FUNCTION "public"."refresh_payout_holds_from_verified_refund"();



ALTER TABLE ONLY "public"."buyer_delivery_confirmation_credentials"
    ADD CONSTRAINT "buyer_delivery_confirmation_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."buyer_delivery_confirmation_requests"
    ADD CONSTRAINT "buyer_delivery_confirmation_requests_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."buyer_delivery_confirmation_requests"
    ADD CONSTRAINT "buyer_delivery_confirmation_requests_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."buyer_wishlist"
    ADD CONSTRAINT "buyer_wishlist_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."buyer_wishlist"
    ADD CONSTRAINT "buyer_wishlist_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customer_addresses"
    ADD CONSTRAINT "customer_addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customer_feedback"
    ADD CONSTRAINT "customer_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customer_support_requests"
    ADD CONSTRAINT "customer_support_requests_intake_recorded_by_fkey" FOREIGN KEY ("intake_recorded_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."customer_support_requests"
    ADD CONSTRAINT "customer_support_requests_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."customer_support_requests"
    ADD CONSTRAINT "customer_support_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."marketplace_admins"
    ADD CONSTRAINT "marketplace_admins_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."marketplace_admins"
    ADD CONSTRAINT "marketplace_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_order_events"
    ADD CONSTRAINT "marketplace_order_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."marketplace_order_events"
    ADD CONSTRAINT "marketplace_order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_order_events"
    ADD CONSTRAINT "marketplace_order_events_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_payment_receipts"
    ADD CONSTRAINT "marketplace_payment_receipts_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_payment_receipts"
    ADD CONSTRAINT "marketplace_payment_receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_payment_receipts"
    ADD CONSTRAINT "marketplace_payment_receipts_payment_transaction_id_fkey" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."marketplace_payment_transactions"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_payment_transactions"
    ADD CONSTRAINT "marketplace_payment_transactions_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_payment_transactions"
    ADD CONSTRAINT "marketplace_payment_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_refund_transactions"
    ADD CONSTRAINT "marketplace_refund_transactions_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_refund_transactions"
    ADD CONSTRAINT "marketplace_refund_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_refund_transactions"
    ADD CONSTRAINT "marketplace_refund_transactions_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_refund_transactions"
    ADD CONSTRAINT "marketplace_refund_transactions_payment_transaction_id_fkey" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."marketplace_payment_transactions"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_seller_sub_orders"
    ADD CONSTRAINT "marketplace_seller_sub_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_seller_sub_orders"
    ADD CONSTRAINT "marketplace_seller_sub_orders_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_service_media"
    ADD CONSTRAINT "marketplace_service_media_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_service_media"
    ADD CONSTRAINT "marketplace_service_media_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "public"."marketplace_services"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."marketplace_service_private"
    ADD CONSTRAINT "marketplace_service_private_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."marketplace_service_private"
    ADD CONSTRAINT "marketplace_service_private_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "public"."marketplace_services"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."marketplace_services"
    ADD CONSTRAINT "marketplace_services_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_cancellation_request_history"
    ADD CONSTRAINT "order_cancellation_request_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."order_cancellation_request_history"
    ADD CONSTRAINT "order_cancellation_request_history_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."order_cancellation_requests"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_cancellation_requests"
    ADD CONSTRAINT "order_cancellation_requests_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_cancellation_requests"
    ADD CONSTRAINT "order_cancellation_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_cancellation_requests"
    ADD CONSTRAINT "order_cancellation_requests_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_cancellation_requests"
    ADD CONSTRAINT "order_cancellation_requests_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_item_refund_request_history"
    ADD CONSTRAINT "order_item_refund_request_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."order_item_refund_request_history"
    ADD CONSTRAINT "order_item_refund_request_history_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."order_item_refund_requests"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_item_refund_requests"
    ADD CONSTRAINT "order_item_refund_requests_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_item_refund_requests"
    ADD CONSTRAINT "order_item_refund_requests_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_item_refund_requests"
    ADD CONSTRAINT "order_item_refund_requests_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_item_refund_requests"
    ADD CONSTRAINT "order_item_refund_requests_payment_transaction_id_fkey" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."marketplace_payment_transactions"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_seller_approved_by_fkey" FOREIGN KEY ("seller_approved_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_status_history"
    ADD CONSTRAINT "order_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."order_status_history"
    ADD CONSTRAINT "order_status_history_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."platform_account_access"
    ADD CONSTRAINT "platform_account_access_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."platform_account_access"
    ADD CONSTRAINT "platform_account_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."platform_staff_audit_logs"
    ADD CONSTRAINT "platform_staff_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."platform_staff_audit_logs"
    ADD CONSTRAINT "platform_staff_audit_logs_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."platform_staff_invitations"
    ADD CONSTRAINT "platform_staff_invitations_accepted_by_fkey" FOREIGN KEY ("accepted_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."platform_staff_invitations"
    ADD CONSTRAINT "platform_staff_invitations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."platform_super_admins"
    ADD CONSTRAINT "platform_super_admins_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."platform_super_admins"
    ADD CONSTRAINT "platform_super_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."premium_subscription_events"
    ADD CONSTRAINT "premium_subscription_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."premium_subscription_events"
    ADD CONSTRAINT "premium_subscription_events_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."premium_subscription_payments"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."premium_subscription_events"
    ADD CONSTRAINT "premium_subscription_events_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."premium_subscription_events"
    ADD CONSTRAINT "premium_subscription_events_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "public"."premium_subscriptions"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."premium_subscription_payments"
    ADD CONSTRAINT "premium_subscription_payments_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."premium_subscription_payments"
    ADD CONSTRAINT "premium_subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "public"."premium_subscriptions"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."premium_subscriptions"
    ADD CONSTRAINT "premium_subscriptions_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."product_inventory_movements"
    ADD CONSTRAINT "product_inventory_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE SET NULL;


ALTER TABLE ONLY "public"."product_media"
    ADD CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_media"
    ADD CONSTRAINT "product_media_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."product_moderation_audit_logs"
    ADD CONSTRAINT "product_moderation_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."product_price_offers"
    ADD CONSTRAINT "product_price_offers_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_price_offers"
    ADD CONSTRAINT "product_price_offers_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_truthfulness_accepted_by_fkey" FOREIGN KEY ("truthfulness_accepted_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."selbu_wallet_accounts"
    ADD CONSTRAINT "selbu_wallet_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."selbu_wallet_transactions"
    ADD CONSTRAINT "selbu_wallet_transactions_payment_transaction_id_fkey" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."marketplace_payment_transactions"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."selbu_wallet_transactions"
    ADD CONSTRAINT "selbu_wallet_transactions_refund_request_id_fkey" FOREIGN KEY ("refund_request_id") REFERENCES "public"."order_item_refund_requests"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."selbu_wallet_transactions"
    ADD CONSTRAINT "selbu_wallet_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."selbu_wallet_transactions"
    ADD CONSTRAINT "selbu_wallet_transactions_wallet_account_id_fkey" FOREIGN KEY ("wallet_account_id") REFERENCES "public"."selbu_wallet_accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_applications"
    ADD CONSTRAINT "seller_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."seller_delivery_data_access_logs"
    ADD CONSTRAINT "seller_delivery_data_access_logs_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_delivery_data_access_logs"
    ADD CONSTRAINT "seller_delivery_data_access_logs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_delivery_data_access_logs"
    ADD CONSTRAINT "seller_delivery_data_access_logs_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_delivery_data_access_logs"
    ADD CONSTRAINT "seller_delivery_data_access_logs_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_payment_methods"
    ADD CONSTRAINT "seller_payment_methods_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_payout_eligibility"
    ADD CONSTRAINT "seller_payout_eligibility_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_payout_eligibility"
    ADD CONSTRAINT "seller_payout_eligibility_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_payout_eligibility"
    ADD CONSTRAINT "seller_payout_eligibility_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_product_truthfulness_declarations"
    ADD CONSTRAINT "seller_product_truthfulness_declarations_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."seller_product_truthfulness_declarations"
    ADD CONSTRAINT "seller_product_truthfulness_declarations_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."service_booking_messages"
    ADD CONSTRAINT "service_booking_messages_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "public"."service_bookings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."service_booking_messages"
    ADD CONSTRAINT "service_booking_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."service_booking_private"
    ADD CONSTRAINT "service_booking_private_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "public"."service_bookings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."service_booking_private"
    ADD CONSTRAINT "service_booking_private_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."service_booking_private"
    ADD CONSTRAINT "service_booking_private_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."service_bookings"
    ADD CONSTRAINT "service_bookings_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."service_bookings"
    ADD CONSTRAINT "service_bookings_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."service_bookings"
    ADD CONSTRAINT "service_bookings_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "public"."marketplace_services"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."support_access_audit_logs"
    ADD CONSTRAINT "support_access_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."support_access_audit_logs"
    ADD CONSTRAINT "support_access_audit_logs_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."customer_support_requests"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."support_staff_memberships"
    ADD CONSTRAINT "support_staff_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."support_ticket_assignments"
    ADD CONSTRAINT "support_ticket_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."support_ticket_assignments"
    ADD CONSTRAINT "support_ticket_assignments_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."support_ticket_assignments"
    ADD CONSTRAINT "support_ticket_assignments_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."customer_support_requests"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."support_ticket_internal_notes"
    ADD CONSTRAINT "support_ticket_internal_notes_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."support_ticket_internal_notes"
    ADD CONSTRAINT "support_ticket_internal_notes_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."customer_support_requests"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."support_ticket_messages"
    ADD CONSTRAINT "support_ticket_messages_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."customer_support_requests"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."support_ticket_messages"
    ADD CONSTRAINT "support_ticket_messages_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."user_account_preferences"
    ADD CONSTRAINT "user_account_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_account_role_events"
    ADD CONSTRAINT "user_account_role_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_account_role_events"
    ADD CONSTRAINT "user_account_role_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."user_account_roles"
    ADD CONSTRAINT "user_account_roles_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_account_roles"
    ADD CONSTRAINT "user_account_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_cart_items"
    ADD CONSTRAINT "user_cart_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_cart_items"
    ADD CONSTRAINT "user_cart_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Admins read all cancellation request history" ON "public"."order_cancellation_request_history" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins read all cancellation requests" ON "public"."order_cancellation_requests" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins read all premium payments" ON "public"."premium_subscription_payments" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins read all premium subscription history" ON "public"."premium_subscription_events" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins read all premium subscriptions" ON "public"."premium_subscriptions" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Admins view own admin assignment" ON "public"."marketplace_admins" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Anyone can read authentication provider settings" ON "public"."auth_provider_settings" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "Anyone can view approved active products" ON "public"."products" FOR SELECT TO "authenticated", "anon" USING ((("is_active" = true) AND ("status" = 'active'::"text") AND ("moderation_status" = 'approved'::"text") AND ("stock" > 0)));



CREATE POLICY "Buyers can add to their own wishlist" ON "public"."buyer_wishlist" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Buyers can remove from their own wishlist" ON "public"."buyer_wishlist" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Buyers can view their own wishlist" ON "public"."buyer_wishlist" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Buyers read own cancellation requests" ON "public"."order_cancellation_requests" FOR SELECT TO "authenticated" USING (("buyer_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Buyers read own payment receipts" ON "public"."marketplace_payment_receipts" FOR SELECT TO "authenticated" USING (("buyer_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Buyers read own payment transactions" ON "public"."marketplace_payment_transactions" FOR SELECT TO "authenticated" USING (("buyer_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Buyers read own refund transactions" ON "public"."marketplace_refund_transactions" FOR SELECT TO "authenticated" USING (("buyer_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Buyers view their own order items" ON "public"."order_items" FOR SELECT TO "authenticated" USING ("public"."is_order_buyer"("order_id"));



CREATE POLICY "Buyers view their own orders" ON "public"."orders" FOR SELECT TO "authenticated" USING (("buyer_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Customers delete own addresses" ON "public"."customer_addresses" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Customers insert own addresses" ON "public"."customer_addresses" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Customers read own addresses" ON "public"."customer_addresses" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Customers read own support requests" ON "public"."customer_support_requests" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Customers submit own support requests" ON "public"."customer_support_requests" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Customers update own addresses" ON "public"."customer_addresses" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Marketplace admins read all products" ON "public"."products" FOR SELECT TO "authenticated" USING ("public"."selbu_is_marketplace_admin"());



CREATE POLICY "Marketplace admins read product declarations" ON "public"."seller_product_truthfulness_declarations" FOR SELECT TO "authenticated" USING ("public"."selbu_is_marketplace_admin"());



CREATE POLICY "Order participants and admins read lifecycle events" ON "public"."marketplace_order_events" FOR SELECT TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM "public"."orders" "o"
  WHERE (("o"."id" = "marketplace_order_events"."order_id") AND ("o"."buyer_id" = ( SELECT "auth"."uid"() AS "uid"))))) OR (EXISTS ( SELECT 1
   FROM "public"."order_items" "oi"
  WHERE (("oi"."order_id" = "marketplace_order_events"."order_id") AND ("oi"."seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND (("marketplace_order_events"."order_item_id" IS NULL) OR ("marketplace_order_events"."order_item_id" = "oi"."id"))))) OR (EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Order participants view history" ON "public"."order_status_history" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM ("public"."order_items" "oi"
     JOIN "public"."orders" "o" ON (("o"."id" = "oi"."order_id")))
  WHERE (("oi"."id" = "order_status_history"."order_item_id") AND (("o"."buyer_id" = "auth"."uid"()) OR ("oi"."seller_id" = "auth"."uid"()))))));



CREATE POLICY "Participants read cancellation request history" ON "public"."order_cancellation_request_history" FOR SELECT TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM "public"."order_cancellation_requests" "cr"
  WHERE (("cr"."id" = "order_cancellation_request_history"."request_id") AND ("cr"."buyer_id" = ( SELECT "auth"."uid"() AS "uid"))))) OR (EXISTS ( SELECT 1
   FROM ("public"."order_cancellation_requests" "cr"
     JOIN "public"."order_items" "oi" ON (("oi"."order_id" = "cr"."order_id")))
  WHERE (("cr"."id" = "order_cancellation_request_history"."request_id") AND ("oi"."seller_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "Public can read currently active product offers" ON "public"."product_price_offers" FOR SELECT TO "authenticated", "anon" USING ((("is_active" = true) AND ("starts_at" <= "now"()) AND (("ends_at" IS NULL) OR ("ends_at" > "now"()))));



CREATE POLICY "Refund participants read item refund history" ON "public"."order_item_refund_request_history" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."order_item_refund_requests" "rr"
  WHERE (("rr"."id" = "order_item_refund_request_history"."request_id") AND (("rr"."buyer_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
           FROM "public"."order_items" "oi"
          WHERE (("oi"."id" = "rr"."order_item_id") AND ("oi"."seller_id" = ( SELECT "auth"."uid"() AS "uid"))))) OR (EXISTS ( SELECT 1
           FROM "public"."marketplace_admins" "ma"
          WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))))));



CREATE POLICY "Refund participants read item refund requests" ON "public"."order_item_refund_requests" FOR SELECT TO "authenticated" USING ((("buyer_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."order_items" "oi"
  WHERE (("oi"."id" = "order_item_refund_requests"."order_item_id") AND ("oi"."seller_id" = ( SELECT "auth"."uid"() AS "uid"))))) OR (EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "SELBU approved sellers create service listings" ON "public"."marketplace_services" FOR INSERT TO "authenticated" WITH CHECK ((("provider_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."seller_applications" "sa"
  WHERE (("sa"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("sa"."status" = 'approved'::"text"))))));



CREATE POLICY "SELBU buyer and provider can view own service bookings" ON "public"."service_bookings" FOR SELECT TO "authenticated" USING ((("buyer_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("provider_id" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "SELBU paid booking participants send chat messages" ON "public"."service_booking_messages" FOR INSERT TO "authenticated" WITH CHECK ((("sender_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("is_system" = false) AND (EXISTS ( SELECT 1
   FROM "public"."service_bookings" "b"
  WHERE (("b"."id" = "service_booking_messages"."booking_id") AND ("b"."payment_status" = 'paid'::"text") AND ("b"."buyer_received_at" IS NULL) AND (("b"."buyer_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("b"."provider_id" = ( SELECT "auth"."uid"() AS "uid"))))))));



CREATE POLICY "SELBU paid booking participants view open chat" ON "public"."service_booking_messages" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."service_bookings" "b"
  WHERE (("b"."id" = "service_booking_messages"."booking_id") AND ("b"."payment_status" = 'paid'::"text") AND ("b"."buyer_received_at" IS NULL) AND (("b"."buyer_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("b"."provider_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "SELBU product media visible for approved products or owner" ON "public"."product_media" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_media"."product_id") AND (("p"."seller_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("p"."is_active" = true) AND ("p"."status" = 'active'::"text") AND ("p"."moderation_status" = 'approved'::"text") AND ("p"."stock" > 0) AND ("p"."archived_at" IS NULL)) OR "public"."selbu_is_marketplace_admin"())))));



CREATE POLICY "SELBU provider manages own private service contact" ON "public"."marketplace_service_private" TO "authenticated" USING (("provider_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ((("provider_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."marketplace_services" "s"
  WHERE (("s"."id" = "marketplace_service_private"."service_id") AND ("s"."provider_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "SELBU providers add media to own pending services" ON "public"."marketplace_service_media" FOR INSERT TO "authenticated" WITH CHECK ((("provider_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."marketplace_services" "s"
  WHERE (("s"."id" = "marketplace_service_media"."service_id") AND ("s"."provider_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("s"."status" = 'pending'::"text") AND ("s"."is_active" = false))))));



CREATE POLICY "SELBU providers delete own service media" ON "public"."marketplace_service_media" FOR DELETE TO "authenticated" USING (("provider_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "SELBU providers delete own unbooked services" ON "public"."marketplace_services" FOR DELETE TO "authenticated" USING ((("provider_id" = ( SELECT "auth"."uid"() AS "uid")) AND (NOT (EXISTS ( SELECT 1
   FROM "public"."service_bookings" "b"
  WHERE ("b"."service_id" = "marketplace_services"."id"))))));



CREATE POLICY "SELBU providers update own services" ON "public"."marketplace_services" FOR UPDATE TO "authenticated" USING (("provider_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ((("provider_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."seller_applications" "sa"
  WHERE (("sa"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("sa"."status" = 'approved'::"text"))))));



CREATE POLICY "SELBU public approved service media or provider own media" ON "public"."marketplace_service_media" FOR SELECT TO "authenticated", "anon" USING ((("provider_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid")))) OR (EXISTS ( SELECT 1
   FROM "public"."marketplace_services" "s"
  WHERE (("s"."id" = "marketplace_service_media"."service_id") AND ("s"."status" = 'approved'::"text") AND ("s"."is_active" = true))))));



CREATE POLICY "SELBU public approved services and provider own services" ON "public"."marketplace_services" FOR SELECT TO "authenticated", "anon" USING (((("status" = 'approved'::"text") AND ("is_active" = true)) OR ("provider_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."marketplace_admins" "ma"
  WHERE ("ma"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "SELBU restrict product visibility to approved listings" ON "public"."products" AS RESTRICTIVE FOR SELECT TO "authenticated", "anon" USING ((("seller_id" = ( SELECT "auth"."uid"() AS "uid")) OR (("is_active" = true) AND ("status" = 'active'::"text") AND ("moderation_status" = 'approved'::"text") AND ("stock" > 0) AND ("archived_at" IS NULL)) OR "public"."selbu_is_marketplace_admin"()));



CREATE POLICY "SELBU sellers add media to own approved account products" ON "public"."product_media" FOR INSERT TO "authenticated" WITH CHECK ((("seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM ("public"."products" "p"
     JOIN "public"."seller_applications" "sa" ON (("sa"."user_id" = "p"."seller_id")))
  WHERE (("p"."id" = "product_media"."product_id") AND ("p"."seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("p"."is_active" = false) AND ("p"."status" = 'pending'::"text") AND ("p"."moderation_status" = 'pending'::"text") AND ("sa"."status" = 'approved'::"text"))))));



CREATE POLICY "SELBU sellers delete own product media" ON "public"."product_media" FOR DELETE TO "authenticated" USING ((("seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_media"."product_id") AND ("p"."seller_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "SELBU sellers insert own pending products" ON "public"."products" FOR INSERT TO "authenticated" WITH CHECK ((("seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("status" = 'pending'::"text") AND ("is_active" = false) AND (EXISTS ( SELECT 1
   FROM "public"."seller_applications" "sa"
  WHERE (("sa"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("sa"."status" = 'approved'::"text"))))));



CREATE POLICY "SELBU sellers update own products" ON "public"."products" FOR UPDATE TO "authenticated" USING ((("seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."seller_applications" "sa"
  WHERE (("sa"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("sa"."status" = 'approved'::"text")))))) WITH CHECK ((("seller_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."seller_applications" "sa"
  WHERE (("sa"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("sa"."status" = 'approved'::"text"))))));



CREATE POLICY "Sellers can read own payout method metadata" ON "public"."seller_payment_methods" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers can read their own product offers" ON "public"."product_price_offers" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers can view own products" ON "public"."products" FOR SELECT TO "authenticated" USING (("seller_id" = "auth"."uid"()));



CREATE POLICY "Sellers read cancellation requests for own items" ON "public"."order_cancellation_requests" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."order_items" "oi"
  WHERE (("oi"."order_id" = "order_cancellation_requests"."order_id") AND ("oi"."seller_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Sellers read own inventory movements" ON "public"."product_inventory_movements" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers read own premium payments" ON "public"."premium_subscription_payments" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers read own premium subscription" ON "public"."premium_subscriptions" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers read own premium subscription history" ON "public"."premium_subscription_events" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers read own product declarations" ON "public"."seller_product_truthfulness_declarations" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers view own order items" ON "public"."order_items" FOR SELECT TO "authenticated" USING (("seller_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Sellers view own payout eligibility" ON "public"."seller_payout_eligibility" FOR SELECT TO "authenticated" USING (("seller_id" = "auth"."uid"()));



CREATE POLICY "Staff can read own membership" ON "public"."support_staff_memberships" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "Users can add items to their own cart" ON "public"."user_cart_items" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can read their own account preferences" ON "public"."user_account_preferences" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can read their own account role events" ON "public"."user_account_role_events" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can read their own account roles" ON "public"."user_account_roles" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can read their own cart items" ON "public"."user_cart_items" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can read their own feedback" ON "public"."customer_feedback" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can remove their own cart items" ON "public"."user_cart_items" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can submit their own seller application" ON "public"."seller_applications" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = "auth"."uid"()) AND ("status" = 'pending'::"text")));



CREATE POLICY "Users can update their own cart items" ON "public"."user_cart_items" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can view their own seller application" ON "public"."seller_applications" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "Users read own SELBU wallet account" ON "public"."selbu_wallet_accounts" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users read own SELBU wallet transactions" ON "public"."selbu_wallet_transactions" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users update own notifications" ON "public"."notifications" FOR UPDATE TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "Users view own notifications" ON "public"."notifications" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."auth_provider_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."buyer_delivery_confirmation_credentials" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."buyer_delivery_confirmation_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."buyer_wishlist" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."customer_addresses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."customer_feedback" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."customer_support_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_admins" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_commission_tiers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_order_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_payment_receipts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_payment_transactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_refund_transactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_seller_sub_orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_service_media" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_service_private" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."marketplace_services" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_cancellation_request_history" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_cancellation_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_item_refund_request_history" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_item_refund_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_status_history" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."platform_account_access" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."platform_staff_audit_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."platform_staff_invitations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."platform_super_admins" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."premium_subscription_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."premium_subscription_payments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."premium_subscriptions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_inventory_movements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_media" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_moderation_audit_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_price_offers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."selbu_ai_rate_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."selbu_wallet_accounts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."selbu_wallet_transactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."seller_applications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."seller_delivery_data_access_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."seller_payment_methods" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."seller_payout_eligibility" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."seller_product_truthfulness_declarations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."service_booking_messages" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."service_booking_private" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."service_bookings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."support_access_audit_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."support_staff_memberships" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."support_ticket_assignments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."support_ticket_internal_notes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."support_ticket_messages" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_account_preferences" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_account_role_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_account_roles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_cart_items" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."account_deactivate_seller_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_deactivate_seller_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."account_deactivate_seller_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."account_enable_buyer_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_enable_buyer_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."account_enable_buyer_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."account_my_access_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_my_access_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."account_my_access_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."account_request_seller_reactivation_v1"("p_business_name" "text", "p_phone" "text", "p_business_description" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_request_seller_reactivation_v1"("p_business_name" "text", "p_phone" "text", "p_business_description" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."account_request_seller_reactivation_v1"("p_business_name" "text", "p_phone" "text", "p_business_description" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."account_set_active_mode_v1"("p_mode" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_set_active_mode_v1"("p_mode" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."account_set_active_mode_v1"("p_mode" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_decide_order_cancellation_request"("p_request_id" "uuid", "p_decision" "text", "p_explanation" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_decide_order_cancellation_request"("p_request_id" "uuid", "p_decision" "text", "p_explanation" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_decide_order_cancellation_request"("p_request_id" "uuid", "p_decision" "text", "p_explanation" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_reinstate_premium_seller"("p_seller_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_reinstate_premium_seller"("p_seller_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_reinstate_premium_seller"("p_seller_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_review_product_v1"("p_product_id" bigint, "p_decision" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_review_product_v1"("p_product_id" bigint, "p_decision" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_review_product_v1"("p_product_id" bigint, "p_decision" "text", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_review_service_v1"("p_service_id" "uuid", "p_decision" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_review_service_v1"("p_service_id" "uuid", "p_decision" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_review_service_v1"("p_service_id" "uuid", "p_decision" "text", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_suspend_premium_seller"("p_seller_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_suspend_premium_seller"("p_seller_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_suspend_premium_seller"("p_seller_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."buyer_appeal_cancellation_decision"("p_request_id" "uuid", "p_explanation" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."buyer_appeal_cancellation_decision"("p_request_id" "uuid", "p_explanation" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."buyer_appeal_cancellation_decision"("p_request_id" "uuid", "p_explanation" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."buyer_confirm_order_item_delivery"("p_order_item_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."buyer_confirm_order_item_delivery"("p_order_item_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."buyer_confirm_order_item_delivery_with_pin_v1"("p_order_item_id" "uuid", "p_pin" "text", "p_idempotency_key" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."buyer_confirm_order_item_delivery_with_pin_v1"("p_order_item_id" "uuid", "p_pin" "text", "p_idempotency_key" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."buyer_confirm_order_item_delivery_with_pin_v1"("p_order_item_id" "uuid", "p_pin" "text", "p_idempotency_key" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."buyer_set_delivery_confirmation_pin_v1"("p_pin" "text", "p_current_pin" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."buyer_set_delivery_confirmation_pin_v1"("p_pin" "text", "p_current_pin" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."buyer_set_delivery_confirmation_pin_v1"("p_pin" "text", "p_current_pin" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."capture_marketplace_order_item_status_event"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."capture_marketplace_order_item_status_event"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."capture_marketplace_order_status_event"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."capture_marketplace_order_status_event"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."capture_marketplace_payment_insert_event"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."capture_marketplace_payment_insert_event"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."capture_marketplace_refund_insert_event"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."capture_marketplace_refund_insert_event"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."capture_seller_payout_eligibility_event"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."capture_seller_payout_eligibility_event"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."confirm_service_booking_payment_v1"("p_booking_id" "uuid", "p_provider_reference" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_service_booking_payment_v1"("p_booking_id" "uuid", "p_provider_reference" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_marketplace_order"("p_items" "jsonb", "p_delivery_phone" "text", "p_delivery_address" "text", "p_checkout_idempotency_key" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_marketplace_order"("p_items" "jsonb", "p_delivery_phone" "text", "p_delivery_address" "text", "p_checkout_idempotency_key" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."create_marketplace_order"("p_items" "jsonb", "p_delivery_phone" "text", "p_delivery_address" "text", "p_checkout_idempotency_key" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."customer_care_assert_staff_access"("p_action" "text", "p_limit" integer, "p_window_seconds" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_assert_staff_access"("p_action" "text", "p_limit" integer, "p_window_seconds" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_customer_create_request_v1"("p_full_name" "text", "p_email" "text", "p_phone" "text", "p_category" "text", "p_order_number" "text", "p_order_item_id" "uuid", "p_subject" "text", "p_description" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_customer_create_request_v1"("p_full_name" "text", "p_email" "text", "p_phone" "text", "p_category" "text", "p_order_number" "text", "p_order_item_id" "uuid", "p_subject" "text", "p_description" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_customer_create_request_v1"("p_full_name" "text", "p_email" "text", "p_phone" "text", "p_category" "text", "p_order_number" "text", "p_order_item_id" "uuid", "p_subject" "text", "p_description" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_customer_get_conversation_v1"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_customer_get_conversation_v1"("p_request_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_customer_get_conversation_v1"("p_request_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_customer_send_reply_v1"("p_request_id" "uuid", "p_body" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_customer_send_reply_v1"("p_request_id" "uuid", "p_body" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_customer_send_reply_v1"("p_request_id" "uuid", "p_body" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."customer_care_set_ticket_sla"() TO "anon";
GRANT ALL ON FUNCTION "public"."customer_care_set_ticket_sla"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_set_ticket_sla"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_add_internal_note_v1"("p_request_id" "uuid", "p_body" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_add_internal_note_v1"("p_request_id" "uuid", "p_body" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_add_internal_note_v1"("p_request_id" "uuid", "p_body" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_assign_request_v1"("p_request_id" "uuid", "p_assignee" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_assign_request_v1"("p_request_id" "uuid", "p_assignee" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_assign_request_v1"("p_request_id" "uuid", "p_assignee" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_claim_request_v3"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_claim_request_v3"("p_request_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_claim_request_v3"("p_request_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_escalate_ticket_v1"("p_request_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_escalate_ticket_v1"("p_request_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_escalate_ticket_v1"("p_request_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_get_analytics_v1"("p_from" timestamp with time zone, "p_to" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_analytics_v1"("p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_analytics_v1"("p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_get_conversation_v1"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_conversation_v1"("p_request_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_conversation_v1"("p_request_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v2"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v2"("p_request_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v3"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v3"("p_request_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v3"("p_request_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v4"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v4"("p_request_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_get_request_detail_v4"("p_request_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_list_requests"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_requests"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_list_requests_v2"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_requests_v2"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_list_requests_v3"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_requests_v3"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_requests_v3"() TO "service_role";


REVOKE ALL ON FUNCTION "public"."customer_care_staff_list_requests_v4"("p_search" "text", "p_status" "text", "p_priority" "text", "p_department" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_requests_v4"("p_search" "text", "p_status" "text", "p_priority" "text", "p_department" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_requests_v4"("p_search" "text", "p_status" "text", "p_priority" "text", "p_department" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_list_team_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_team_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_list_team_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_lookup_order_v1"("p_order_number" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_lookup_order_v1"("p_order_number" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_lookup_order_v1"("p_order_number" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_record_inbound_request_v1"("p_buyer_id" "uuid", "p_order_number" "text", "p_category" "text", "p_subject" "text", "p_description" "text", "p_channel" "text", "p_customer_confirmed" boolean, "p_verification_method" "text", "p_intake_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_record_inbound_request_v1"("p_buyer_id" "uuid", "p_order_number" "text", "p_category" "text", "p_subject" "text", "p_description" "text", "p_channel" "text", "p_customer_confirmed" boolean, "p_verification_method" "text", "p_intake_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_record_inbound_request_v1"("p_buyer_id" "uuid", "p_order_number" "text", "p_category" "text", "p_subject" "text", "p_description" "text", "p_channel" "text", "p_customer_confirmed" boolean, "p_verification_method" "text", "p_intake_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_reveal_order_contacts_v1"("p_order_number" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_reveal_order_contacts_v1"("p_order_number" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_reveal_order_contacts_v1"("p_order_number" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_send_reply_v1"("p_request_id" "uuid", "p_body" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_send_reply_v1"("p_request_id" "uuid", "p_body" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_send_reply_v1"("p_request_id" "uuid", "p_body" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_update_request_status"("p_request_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_request_status"("p_request_id" "uuid", "p_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v2"("p_request_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v2"("p_request_id" "uuid", "p_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v3"("p_request_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v3"("p_request_id" "uuid", "p_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v3"("p_request_id" "uuid", "p_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v4"("p_request_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v4"("p_request_id" "uuid", "p_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_request_status_v4"("p_request_id" "uuid", "p_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_staff_update_ticket_fields_v1"("p_request_id" "uuid", "p_priority" "text", "p_department" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_ticket_fields_v1"("p_request_id" "uuid", "p_priority" "text", "p_department" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_care_staff_update_ticket_fields_v1"("p_request_id" "uuid", "p_priority" "text", "p_department" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_care_validate_ticket_order_link_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_care_validate_ticket_order_link_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."customer_feedback_submit_v1"("p_message" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."customer_feedback_submit_v1"("p_message" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."customer_feedback_submit_v1"("p_message" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_seller_payment_method"("p_method_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_seller_payment_method"("p_method_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_seller_payment_method"("p_method_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."expire_due_premium_subscriptions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."expire_due_premium_subscriptions"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."expire_unpaid_marketplace_orders"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."expire_unpaid_marketplace_orders"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_premium_product_badge_status"("p_product_ids" bigint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_premium_product_badge_status"("p_product_ids" bigint[]) TO "anon";
GRANT ALL ON FUNCTION "public"."get_premium_product_badge_status"("p_product_ids" bigint[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_premium_product_badge_status"("p_product_ids" bigint[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_premium_showcase_products"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_premium_showcase_products"("p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_premium_showcase_products"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_premium_showcase_products"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_selbu_commission_quote_v1"("p_seller_price" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_selbu_commission_quote_v1"("p_seller_price" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."get_selbu_commission_quote_v1"("p_seller_price" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_selbu_commission_quote_v1"("p_seller_price" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_selbu_product_customer_prices"("p_product_ids" bigint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_selbu_product_customer_prices"("p_product_ids" bigint[]) TO "anon";
GRANT ALL ON FUNCTION "public"."get_selbu_product_customer_prices"("p_product_ids" bigint[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_selbu_product_customer_prices"("p_product_ids" bigint[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_seller_payment_methods"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_seller_payment_methods"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_seller_payment_methods"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_service_booking_contacts_v1"("p_booking_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_service_booking_contacts_v1"("p_booking_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_service_booking_contacts_v1"("p_booking_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_fulfillment_during_item_refund_countdown"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_fulfillment_during_item_refund_countdown"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_seller_fulfillment_during_cancellation"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_seller_fulfillment_during_cancellation"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_order_buyer"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_order_buyer"("p_order_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_order_buyer"("p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_order_buyer"("p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_order_seller"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_order_seller"("p_order_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_order_seller"("p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_order_seller"("p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_service_booking_received_v1"("p_booking_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_service_booking_received_v1"("p_booking_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_service_booking_received_v1"("p_booking_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."marketplace_ensure_seller_sub_order_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."marketplace_ensure_seller_sub_order_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_accept_staff_invite_v1"("p_invitation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_accept_staff_invite_v1"("p_invitation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_accept_staff_invite_v1"("p_invitation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_admin_create_staff_invite_v1"("p_email" "text", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_admin_create_staff_invite_v1"("p_email" "text", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_admin_create_staff_invite_v1"("p_email" "text", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_admin_list_staff_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_admin_list_staff_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_admin_list_staff_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_admin_revoke_staff_invite_v1"("p_invitation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_admin_revoke_staff_invite_v1"("p_invitation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_admin_revoke_staff_invite_v1"("p_invitation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_admin_revoke_staff_v1"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_admin_revoke_staff_v1"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_admin_revoke_staff_v1"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_admin_set_account_status_v1"("p_user_id" "uuid", "p_status" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_admin_set_account_status_v1"("p_user_id" "uuid", "p_status" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_admin_set_account_status_v1"("p_user_id" "uuid", "p_status" "text", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_admin_set_staff_v1"("p_user_id" "uuid", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_admin_set_staff_v1"("p_user_id" "uuid", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_admin_set_staff_v1"("p_user_id" "uuid", "p_role" "text", "p_department" "text", "p_permissions" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_is_current_user_super_admin_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_is_current_user_super_admin_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_is_current_user_super_admin_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_my_access_context_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_my_access_context_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_my_access_context_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."platform_my_account_status_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."platform_my_account_status_v1"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."platform_my_account_status_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."process_due_order_item_refund_requests"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."process_due_order_item_refund_requests"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_product_inventory_movement"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_product_inventory_movement"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_verified_marketplace_payment"("p_order_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_verified_marketplace_payment"("p_order_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_verified_marketplace_refund"("p_payment_transaction_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_verified_marketplace_refund"("p_payment_transaction_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_verified_order_item_mobile_money_refund"("p_refund_request_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_verified_order_item_mobile_money_refund"("p_refund_request_id" "uuid", "p_provider_name" "text", "p_provider_refund_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_verified_premium_payment"("p_seller_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_verified_premium_payment"("p_seller_id" "uuid", "p_provider_name" "text", "p_payment_method" "text", "p_provider_transaction_reference" "text", "p_amount" numeric, "p_verified_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."refresh_payout_hold_after_eligibility_insert"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_payout_hold_after_eligibility_insert"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."refresh_payout_holds_from_cancellation_request"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_payout_holds_from_cancellation_request"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."refresh_payout_holds_from_item_refund_request"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_payout_holds_from_item_refund_request"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."refresh_payout_holds_from_verified_refund"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_payout_holds_from_verified_refund"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."refresh_seller_payout_holds"("p_order_id" "uuid", "p_order_item_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_seller_payout_holds"("p_order_id" "uuid", "p_order_item_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."request_service_booking_refund_v1"("p_booking_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_service_booking_refund_v1"("p_booking_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."request_service_booking_refund_v1"("p_booking_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."request_service_booking_v1"("p_service_id" "uuid", "p_scheduled_at" timestamp with time zone, "p_buyer_phone" "text", "p_buyer_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_service_booking_v1"("p_service_id" "uuid", "p_scheduled_at" timestamp with time zone, "p_buyer_phone" "text", "p_buyer_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."request_service_booking_v1"("p_service_id" "uuid", "p_scheduled_at" timestamp with time zone, "p_buyer_phone" "text", "p_buyer_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."respond_service_booking_v1"("p_booking_id" "uuid", "p_approve" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."respond_service_booking_v1"("p_booking_id" "uuid", "p_approve" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."respond_service_booking_v1"("p_booking_id" "uuid", "p_approve" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "anon";
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_seller_payment_method"("p_method_type" "text", "p_provider" "text", "p_account_number" "text", "p_account_holder_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_seller_payment_method"("p_method_type" "text", "p_provider" "text", "p_account_number" "text", "p_account_holder_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_seller_payment_method"("p_method_type" "text", "p_provider" "text", "p_account_number" "text", "p_account_holder_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_selbu_marketplace_products"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_selbu_marketplace_products"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."search_selbu_marketplace_products"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_selbu_marketplace_products"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_selbu_marketplace_products_v2"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_selbu_marketplace_products_v2"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."search_selbu_marketplace_products_v2"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_selbu_marketplace_products_v2"("p_category" "text", "p_search" "text", "p_min_customer_price" numeric, "p_max_customer_price" numeric, "p_sort" "text", "p_offset" integer, "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_ai_rate_limit_v1"("p_limit" integer, "p_window_seconds" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_ai_rate_limit_v1"("p_limit" integer, "p_window_seconds" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."selbu_ai_rate_limit_v1"("p_limit" integer, "p_window_seconds" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."selbu_ai_rate_limit_v1"("p_limit" integer, "p_window_seconds" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_assign_initial_buyer_role_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_assign_initial_buyer_role_v1"() TO "service_role";



GRANT ALL ON FUNCTION "public"."selbu_guard_product_listing"() TO "anon";
GRANT ALL ON FUNCTION "public"."selbu_guard_product_listing"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."selbu_guard_product_listing"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_is_marketplace_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_is_marketplace_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."selbu_is_marketplace_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."selbu_is_marketplace_admin"() TO "service_role";



GRANT ALL ON FUNCTION "public"."selbu_listing_text_has_contact"("p_text" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."selbu_listing_text_has_contact"("p_text" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."selbu_listing_text_has_contact"("p_text" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."selbu_prevent_service_provider_self_approval"() TO "anon";
GRANT ALL ON FUNCTION "public"."selbu_prevent_service_provider_self_approval"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."selbu_prevent_service_provider_self_approval"() TO "service_role";



GRANT ALL ON FUNCTION "public"."selbu_record_product_truthfulness_declaration"() TO "anon";
GRANT ALL ON FUNCTION "public"."selbu_record_product_truthfulness_declaration"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."selbu_record_product_truthfulness_declaration"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_require_active_seller_for_order_item_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_require_active_seller_for_order_item_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_require_active_seller_role_for_product_write_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_require_active_seller_role_for_product_write_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_require_active_seller_role_for_service_write_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_require_active_seller_role_for_service_write_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_require_buyer_role_for_order_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_require_buyer_role_for_order_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_require_buyer_role_for_service_booking_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_require_buyer_role_for_service_booking_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."selbu_sync_approved_seller_role_v1"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."selbu_sync_approved_seller_role_v1"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."seller_archive_product"("p_product_id" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seller_archive_product"("p_product_id" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."seller_archive_product"("p_product_id" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."seller_get_order_fulfillment_details"("p_order_item_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seller_get_order_fulfillment_details"("p_order_item_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."seller_get_order_fulfillment_details"("p_order_item_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."seller_get_order_items_with_order_summary"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seller_get_order_items_with_order_summary"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."seller_get_order_items_with_order_summary"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."seller_remove_product_offer_v1"("p_product_id" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seller_remove_product_offer_v1"("p_product_id" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."seller_remove_product_offer_v1"("p_product_id" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."seller_respond_to_cancellation_request"("p_request_id" "uuid", "p_response" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seller_respond_to_cancellation_request"("p_request_id" "uuid", "p_response" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."seller_respond_to_cancellation_request"("p_request_id" "uuid", "p_response" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."seller_set_product_offer_v1"("p_product_id" bigint, "p_original_price" numeric, "p_offer_price" numeric, "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seller_set_product_offer_v1"("p_product_id" bigint, "p_original_price" numeric, "p_offer_price" numeric, "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."seller_set_product_offer_v1"("p_product_id" bigint, "p_original_price" numeric, "p_offer_price" numeric, "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."seller_update_order_item_status"("p_order_item_id" "uuid", "p_new_status" "text", "p_tracking_number" "text", "p_delivery_provider" "text", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seller_update_order_item_status"("p_order_item_id" "uuid", "p_new_status" "text", "p_tracking_number" "text", "p_delivery_provider" "text", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."seller_update_order_item_status"("p_order_item_id" "uuid", "p_new_status" "text", "p_tracking_number" "text", "p_delivery_provider" "text", "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_customer_account_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_customer_account_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_customer_account_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_customer_default_address"("p_address_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."set_customer_default_address"("p_address_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_customer_default_address"("p_address_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_seller_payment_method_state"("p_method_id" "uuid", "p_is_active" boolean, "p_is_primary" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_seller_payment_method_state"("p_method_id" "uuid", "p_is_active" boolean, "p_is_primary" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_seller_payment_method_state"("p_method_id" "uuid", "p_is_active" boolean, "p_is_primary" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_user_cart_item_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_user_cart_item_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_user_cart_item_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."stamp_order_item_lifecycle_fields"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."stamp_order_item_lifecycle_fields"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."submit_order_cancellation_request"("p_order_id" "uuid", "p_reason_code" "text", "p_explanation" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_order_cancellation_request"("p_order_id" "uuid", "p_reason_code" "text", "p_explanation" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."submit_order_cancellation_request"("p_order_id" "uuid", "p_reason_code" "text", "p_explanation" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."submit_order_item_refund_request"("p_order_item_id" "uuid", "p_reason_code" "text", "p_explanation" "text", "p_refund_method" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_order_item_refund_request"("p_order_item_id" "uuid", "p_reason_code" "text", "p_explanation" "text", "p_refund_method" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."submit_order_item_refund_request"("p_order_item_id" "uuid", "p_reason_code" "text", "p_explanation" "text", "p_refund_method" "text") TO "service_role";



GRANT ALL ON TABLE "public"."auth_provider_settings" TO "anon";
GRANT ALL ON TABLE "public"."auth_provider_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."auth_provider_settings" TO "service_role";



GRANT ALL ON TABLE "public"."buyer_delivery_confirmation_credentials" TO "service_role";



GRANT ALL ON TABLE "public"."buyer_delivery_confirmation_requests" TO "service_role";



GRANT ALL ON TABLE "public"."buyer_wishlist" TO "anon";
GRANT ALL ON TABLE "public"."buyer_wishlist" TO "authenticated";
GRANT ALL ON TABLE "public"."buyer_wishlist" TO "service_role";



GRANT ALL ON TABLE "public"."customer_addresses" TO "anon";
GRANT ALL ON TABLE "public"."customer_addresses" TO "authenticated";
GRANT ALL ON TABLE "public"."customer_addresses" TO "service_role";



GRANT ALL ON TABLE "public"."customer_feedback" TO "service_role";
GRANT SELECT ON TABLE "public"."customer_feedback" TO "authenticated";



GRANT SELECT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."customer_support_requests" TO "anon";
GRANT SELECT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."customer_support_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."customer_support_requests" TO "service_role";



GRANT ALL ON TABLE "public"."marketplace_admins" TO "service_role";
GRANT SELECT ON TABLE "public"."marketplace_admins" TO "authenticated";



GRANT ALL ON TABLE "public"."marketplace_commission_tiers" TO "service_role";



GRANT ALL ON SEQUENCE "public"."marketplace_commission_tiers_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."marketplace_commission_tiers_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."marketplace_commission_tiers_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."marketplace_order_events" TO "service_role";
GRANT SELECT ON TABLE "public"."marketplace_order_events" TO "authenticated";



GRANT ALL ON TABLE "public"."marketplace_payment_receipts" TO "service_role";
GRANT SELECT ON TABLE "public"."marketplace_payment_receipts" TO "authenticated";



GRANT ALL ON TABLE "public"."marketplace_payment_transactions" TO "service_role";
GRANT SELECT ON TABLE "public"."marketplace_payment_transactions" TO "authenticated";



GRANT ALL ON TABLE "public"."marketplace_refund_transactions" TO "service_role";
GRANT SELECT ON TABLE "public"."marketplace_refund_transactions" TO "authenticated";



GRANT ALL ON TABLE "public"."marketplace_seller_sub_orders" TO "service_role";



GRANT ALL ON TABLE "public"."marketplace_service_media" TO "service_role";
GRANT SELECT ON TABLE "public"."marketplace_service_media" TO "anon";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."marketplace_service_media" TO "authenticated";



GRANT ALL ON TABLE "public"."marketplace_service_private" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."marketplace_service_private" TO "authenticated";



GRANT ALL ON TABLE "public"."marketplace_services" TO "service_role";
GRANT SELECT ON TABLE "public"."marketplace_services" TO "anon";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."marketplace_services" TO "authenticated";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."order_cancellation_request_history" TO "service_role";
GRANT SELECT ON TABLE "public"."order_cancellation_request_history" TO "authenticated";



GRANT ALL ON TABLE "public"."order_cancellation_requests" TO "service_role";
GRANT SELECT ON TABLE "public"."order_cancellation_requests" TO "authenticated";



GRANT ALL ON TABLE "public"."order_item_refund_request_history" TO "service_role";
GRANT SELECT ON TABLE "public"."order_item_refund_request_history" TO "authenticated";



GRANT ALL ON TABLE "public"."order_item_refund_requests" TO "service_role";
GRANT SELECT ON TABLE "public"."order_item_refund_requests" TO "authenticated";



GRANT ALL ON TABLE "public"."order_items" TO "anon";
GRANT ALL ON TABLE "public"."order_items" TO "authenticated";
GRANT ALL ON TABLE "public"."order_items" TO "service_role";



GRANT ALL ON TABLE "public"."order_status_history" TO "anon";
GRANT ALL ON TABLE "public"."order_status_history" TO "authenticated";
GRANT ALL ON TABLE "public"."order_status_history" TO "service_role";



GRANT SELECT,MAINTAIN ON TABLE "public"."orders" TO "anon";
GRANT SELECT,MAINTAIN ON TABLE "public"."orders" TO "authenticated";
GRANT ALL ON TABLE "public"."orders" TO "service_role";



GRANT ALL ON TABLE "public"."platform_account_access" TO "service_role";



GRANT ALL ON TABLE "public"."platform_staff_audit_logs" TO "service_role";



GRANT ALL ON SEQUENCE "public"."platform_staff_audit_logs_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."platform_staff_audit_logs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."platform_staff_audit_logs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."platform_staff_invitations" TO "service_role";



GRANT ALL ON TABLE "public"."platform_super_admins" TO "service_role";



GRANT ALL ON TABLE "public"."premium_subscription_events" TO "service_role";
GRANT SELECT ON TABLE "public"."premium_subscription_events" TO "authenticated";



GRANT ALL ON TABLE "public"."premium_subscription_payments" TO "service_role";
GRANT SELECT ON TABLE "public"."premium_subscription_payments" TO "authenticated";



GRANT ALL ON TABLE "public"."premium_subscriptions" TO "service_role";
GRANT SELECT ON TABLE "public"."premium_subscriptions" TO "authenticated";



GRANT ALL ON TABLE "public"."product_inventory_movements" TO "service_role";
GRANT SELECT ON TABLE "public"."product_inventory_movements" TO "authenticated";



GRANT ALL ON TABLE "public"."product_media" TO "service_role";
GRANT SELECT ON TABLE "public"."product_media" TO "anon";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."product_media" TO "authenticated";



GRANT ALL ON TABLE "public"."product_moderation_audit_logs" TO "service_role";



GRANT ALL ON SEQUENCE "public"."product_moderation_audit_logs_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."product_moderation_audit_logs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."product_moderation_audit_logs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."product_price_offers" TO "service_role";
GRANT SELECT ON TABLE "public"."product_price_offers" TO "anon";
GRANT SELECT ON TABLE "public"."product_price_offers" TO "authenticated";



GRANT SELECT,MAINTAIN ON TABLE "public"."products" TO "anon";
GRANT SELECT,MAINTAIN ON TABLE "public"."products" TO "authenticated";
GRANT ALL ON TABLE "public"."products" TO "service_role";



GRANT INSERT("name"),UPDATE("name") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("description"),UPDATE("description") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("price"),UPDATE("price") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("category"),UPDATE("category") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("image_url"),UPDATE("image_url") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("stock"),UPDATE("stock") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("is_active") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("seller_id") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("status") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("truthfulness_confirmed"),UPDATE("truthfulness_confirmed") ON TABLE "public"."products" TO "authenticated";



GRANT INSERT("truthfulness_policy_version"),UPDATE("truthfulness_policy_version") ON TABLE "public"."products" TO "authenticated";



GRANT ALL ON SEQUENCE "public"."products_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."products_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."products_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."selbu_ai_rate_limits" TO "service_role";



GRANT ALL ON TABLE "public"."selbu_wallet_accounts" TO "service_role";
GRANT SELECT ON TABLE "public"."selbu_wallet_accounts" TO "authenticated";



GRANT ALL ON TABLE "public"."selbu_wallet_transactions" TO "service_role";
GRANT SELECT ON TABLE "public"."selbu_wallet_transactions" TO "authenticated";



GRANT ALL ON TABLE "public"."seller_applications" TO "anon";
GRANT ALL ON TABLE "public"."seller_applications" TO "authenticated";
GRANT ALL ON TABLE "public"."seller_applications" TO "service_role";



GRANT ALL ON TABLE "public"."seller_delivery_data_access_logs" TO "service_role";



GRANT ALL ON TABLE "public"."seller_payment_methods" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."seller_payout_eligibility" TO "authenticated";
GRANT ALL ON TABLE "public"."seller_payout_eligibility" TO "service_role";



GRANT ALL ON TABLE "public"."seller_product_truthfulness_declarations" TO "service_role";
GRANT SELECT ON TABLE "public"."seller_product_truthfulness_declarations" TO "authenticated";



GRANT ALL ON TABLE "public"."service_booking_messages" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."service_booking_messages" TO "authenticated";



GRANT ALL ON TABLE "public"."service_booking_private" TO "service_role";



GRANT ALL ON TABLE "public"."service_bookings" TO "service_role";
GRANT SELECT ON TABLE "public"."service_bookings" TO "authenticated";



GRANT ALL ON TABLE "public"."support_access_audit_logs" TO "service_role";



GRANT ALL ON SEQUENCE "public"."support_access_audit_logs_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."support_access_audit_logs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."support_access_audit_logs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."support_staff_memberships" TO "service_role";
GRANT SELECT ON TABLE "public"."support_staff_memberships" TO "authenticated";



GRANT ALL ON TABLE "public"."support_ticket_assignments" TO "service_role";



GRANT ALL ON TABLE "public"."support_ticket_internal_notes" TO "service_role";



GRANT ALL ON TABLE "public"."support_ticket_messages" TO "service_role";



GRANT ALL ON TABLE "public"."user_account_preferences" TO "service_role";
GRANT SELECT ON TABLE "public"."user_account_preferences" TO "authenticated";



GRANT ALL ON TABLE "public"."user_account_role_events" TO "service_role";
GRANT SELECT ON TABLE "public"."user_account_role_events" TO "authenticated";



GRANT ALL ON SEQUENCE "public"."user_account_role_events_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."user_account_role_events_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."user_account_role_events_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."user_account_roles" TO "service_role";
GRANT SELECT ON TABLE "public"."user_account_roles" TO "authenticated";



GRANT ALL ON TABLE "public"."user_cart_items" TO "anon";
GRANT ALL ON TABLE "public"."user_cart_items" TO "authenticated";
GRANT ALL ON TABLE "public"."user_cart_items" TO "service_role";



GRANT ALL ON SEQUENCE "public"."user_cart_items_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."user_cart_items_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."user_cart_items_id_seq" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";






