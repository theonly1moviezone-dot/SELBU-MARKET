-- Close refund-review gaps in GPS visibility, GPS updates and invitation acceptance.
-- This migration is additive and does not alter production until separately approved/applied.
BEGIN;

CREATE OR REPLACE FUNCTION public.seller_get_delivery_live_location_v1(p_order_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_applications sa
    JOIN public.user_account_roles r
      ON r.user_id = sa.user_id
     AND r.role = 'seller'
     AND r.is_active = true
    WHERE sa.user_id = v_user
      AND sa.status = 'approved'
  ) OR EXISTS (
    SELECT 1
    FROM public.platform_account_access a
    WHERE a.user_id = v_user
      AND a.status = 'suspended'
  ) THEN
    RETURN pg_catalog.jsonb_build_object('available', false);
  END IF;

  IF public.selbu_order_item_has_active_refund_v1(p_order_item_id) THEN
    RETURN pg_catalog.jsonb_build_object('available', false);
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'latitude', l.latitude,
    'longitude', l.longitude,
    'accuracy_m', l.accuracy_m,
    'updated_at', l.updated_at,
    'sharing_stopped', false,
    'stale', l.updated_at < pg_catalog.now() - interval '5 minutes'
  )
  INTO v_result
  FROM public.delivery_live_locations l
  JOIN public.order_items oi ON oi.id = l.order_item_id
  JOIN public.orders o ON o.id = oi.order_id
  WHERE l.order_item_id = p_order_item_id
    AND l.buyer_id = o.buyer_id
    AND l.seller_id = v_user
    AND oi.seller_id = v_user
    AND l.stopped_at IS NULL
    AND o.status IN ('paid', 'processing', 'shipped')
    AND oi.status IN ('processing', 'shipped');

  IF v_result IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('available', false);
  END IF;

  RETURN pg_catalog.jsonb_build_object('available', true, 'location', v_result);
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_get_delivery_live_location_v1(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_get_delivery_live_location_v1(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.selbu_guard_delivery_assignment_refund_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status IN ('pending', 'accepted', 'handover_reported')
     AND public.selbu_order_item_has_active_refund_v1(NEW.order_item_id) THEN
    RAISE EXCEPTION 'Delivery assignment unavailable during refund or return review.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.selbu_guard_delivery_assignment_refund_v1()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS selbu_guard_delivery_assignment_refund
  ON public.delivery_assignments;
CREATE TRIGGER selbu_guard_delivery_assignment_refund
BEFORE INSERT OR UPDATE ON public.delivery_assignments
FOR EACH ROW
EXECUTE FUNCTION public.selbu_guard_delivery_assignment_refund_v1();

CREATE OR REPLACE FUNCTION public.selbu_guard_delivery_live_location_refund_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- Stopping an existing share must remain possible during a refund review.
  IF NEW.stopped_at IS NULL
     AND public.selbu_order_item_has_active_refund_v1(NEW.order_item_id) THEN
    RAISE EXCEPTION 'GPS sharing unavailable during refund or return review.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.selbu_guard_delivery_live_location_refund_v1()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS selbu_guard_delivery_live_location_refund
  ON public.delivery_live_locations;
CREATE TRIGGER selbu_guard_delivery_live_location_refund
BEFORE INSERT OR UPDATE ON public.delivery_live_locations
FOR EACH ROW
EXECUTE FUNCTION public.selbu_guard_delivery_live_location_refund_v1();

COMMIT;
