-- Revalidate seller authorization for address/phone disclosure and suppress courier data during refund review.
BEGIN;

CREATE OR REPLACE FUNCTION public.selbu_order_item_has_active_refund_v1(p_order_item_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_active boolean := false;
BEGIN
  IF pg_catalog.to_regclass('public.order_item_refund_requests') IS NULL THEN
    RETURN false;
  END IF;
  EXECUTE
    'SELECT EXISTS (
       SELECT 1 FROM public.order_item_refund_requests rr
       WHERE rr.order_item_id = $1
         AND rr.request_status IN (
           ''countdown_active'',
           ''return_review_required'',
           ''mobile_money_pending_provider''
         )
     )'
  INTO v_active
  USING p_order_item_id;
  RETURN COALESCE(v_active, false);
END;
$function$;
REVOKE ALL ON FUNCTION public.selbu_order_item_has_active_refund_v1(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.seller_get_order_fulfillment_details(p_order_item_id uuid)
RETURNS TABLE (
  delivery_address text,
  delivery_phone text,
  access_logged_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_item record;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_applications sa
    JOIN public.user_account_roles r
      ON r.user_id=sa.user_id AND r.role='seller' AND r.is_active=true
    WHERE sa.user_id=v_user AND sa.status='approved'
  ) OR EXISTS (
    SELECT 1 FROM public.platform_account_access a
    WHERE a.user_id=v_user AND a.status='suspended'
  ) THEN
    RAISE EXCEPTION 'Approved seller access required' USING ERRCODE='42501';
  END IF;

  SELECT
    oi.id, oi.order_id, oi.seller_id, oi.status AS item_status,
    o.buyer_id, o.status AS order_status, o.delivery_address, o.delivery_phone
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id=oi.order_id
  WHERE oi.id=p_order_item_id AND oi.seller_id=v_user
  FOR UPDATE OF oi;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order item not found or not owned by this seller.' USING ERRCODE='42501';
  END IF;

  IF v_item.order_status NOT IN ('paid','processing','shipped')
     OR v_item.item_status NOT IN ('pending','processing','shipped') THEN
    RAISE EXCEPTION 'Delivery details unavailable at this order stage.';
  END IF;

  IF public.selbu_order_item_has_active_refund_v1(p_order_item_id) THEN
    RAISE EXCEPTION 'Delivery details restricted during refund or return review.';
  END IF;

  INSERT INTO public.seller_delivery_data_access_logs(order_item_id,order_id,seller_id,buyer_id)
  VALUES(v_item.id,v_item.order_id,v_user,v_item.buyer_id);

  RETURN QUERY SELECT v_item.delivery_address::text,v_item.delivery_phone::text,pg_catalog.now();
END;
$function$;
REVOKE ALL ON FUNCTION public.seller_get_order_fulfillment_details(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.seller_get_order_fulfillment_details(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delivery_list_my_assignments_v1()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
 SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'assignment_id',a.id,'status',a.status,'accepted_at',a.accepted_at,
  'handover_reported_at',a.handover_reported_at,'instructions',a.instructions,
  'order_reference',o.order_number,'product_name',oi.product_name,'quantity',oi.quantity,
  'delivery_address',o.delivery_address,'delivery_phone',o.delivery_phone,
  'location',CASE WHEN l.order_item_id IS NOT NULL THEN pg_catalog.jsonb_build_object(
    'latitude',l.latitude,'longitude',l.longitude,'accuracy_m',l.accuracy_m,'updated_at',l.updated_at
  ) ELSE NULL END
 ) ORDER BY a.created_at DESC),'[]'::jsonb)
 FROM public.delivery_assignments a
 JOIN public.order_items oi ON oi.id=a.order_item_id
 JOIN public.orders o ON o.id=oi.order_id
 LEFT JOIN public.delivery_live_locations l
   ON l.order_item_id=oi.id AND l.buyer_id=o.buyer_id
   AND l.seller_id=a.seller_id AND l.stopped_at IS NULL
 WHERE auth.uid() IS NOT NULL
   AND a.delivery_person_id=auth.uid()
   AND a.status IN ('accepted','handover_reported')
   AND o.status IN ('paid','processing','shipped')
   AND oi.status IN ('processing','shipped')
   AND NOT EXISTS(
     SELECT 1 FROM public.platform_account_access pa
     WHERE pa.user_id=auth.uid() AND pa.status='suspended'
   )
   AND NOT public.selbu_order_item_has_active_refund_v1(oi.id);
$function$;
REVOKE ALL ON FUNCTION public.delivery_list_my_assignments_v1() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delivery_list_my_assignments_v1() TO authenticated;

CREATE OR REPLACE FUNCTION public.delivery_report_handover_v1(p_assignment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_user uuid:=auth.uid(); v_a public.delivery_assignments%ROWTYPE;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN
   RAISE EXCEPTION 'Account suspended' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_a FROM public.delivery_assignments
 WHERE id=p_assignment_id AND delivery_person_id=v_user FOR UPDATE;
 IF NOT FOUND OR v_a.status<>'accepted' THEN
   RETURN pg_catalog.jsonb_build_object('success',false,'message','Delivery task haipatikani.');
 END IF;
 IF NOT EXISTS(
   SELECT 1 FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
   WHERE oi.id=v_a.order_item_id AND oi.status='shipped'
     AND o.status IN ('paid','processing','shipped')
 ) OR public.selbu_order_item_has_active_refund_v1(v_a.order_item_id) THEN
   RETURN pg_catalog.jsonb_build_object('success',false,'message','Oda haijastahili handover kwa sasa.');
 END IF;
 UPDATE public.delivery_assignments SET status='handover_reported',
   handover_reported_at=pg_catalog.now(),updated_at=pg_catalog.now()
 WHERE id=p_assignment_id;
 INSERT INTO public.delivery_assignment_events(assignment_id,actor_user_id,event_type)
 VALUES(p_assignment_id,v_user,'handover_reported');
 -- This report does not mark the order delivered or release any payout.
 RETURN pg_catalog.jsonb_build_object('success',true,'status','handover_reported');
END;
$function$;
REVOKE ALL ON FUNCTION public.delivery_report_handover_v1(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delivery_report_handover_v1(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.selbu_guard_delivery_assignment_refund_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
 IF public.selbu_order_item_has_active_refund_v1(NEW.order_item_id) THEN
   RAISE EXCEPTION 'Delivery assignment unavailable during refund or return review.';
 END IF;
 RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS selbu_guard_delivery_assignment_refund ON public.delivery_assignments;
CREATE TRIGGER selbu_guard_delivery_assignment_refund
BEFORE INSERT ON public.delivery_assignments
FOR EACH ROW EXECUTE FUNCTION public.selbu_guard_delivery_assignment_refund_v1();

COMMIT;
