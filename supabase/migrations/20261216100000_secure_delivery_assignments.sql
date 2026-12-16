-- Order-scoped delivery assignments. Legacy public tracking-token resolver is disabled.
BEGIN;
CREATE TABLE IF NOT EXISTS public.delivery_assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
 seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 delivery_person_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 invitation_token_hash text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','handover_reported','revoked','expired')),
 instructions text CHECK(instructions IS NULL OR length(instructions)<=1000),
 invitation_expires_at timestamptz NOT NULL,
 accepted_at timestamptz,
 handover_reported_at timestamptz,
 revoked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(invitation_token_hash IS NULL OR invitation_token_hash ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS delivery_assignments_active_item_uidx ON public.delivery_assignments(order_item_id) WHERE status IN ('pending','accepted','handover_reported');
CREATE UNIQUE INDEX IF NOT EXISTS delivery_assignments_token_hash_uidx ON public.delivery_assignments(invitation_token_hash) WHERE invitation_token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS delivery_assignments_driver_idx ON public.delivery_assignments(delivery_person_id,status,created_at DESC) WHERE delivery_person_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.delivery_assignment_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 assignment_id uuid NOT NULL REFERENCES public.delivery_assignments(id) ON DELETE RESTRICT,
 actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 event_type text NOT NULL CHECK(event_type IN ('invitation_created','invitation_accepted','assignment_revoked','handover_reported')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_assignment_events_created_idx ON public.delivery_assignment_events(created_at);
CREATE TABLE IF NOT EXISTS public.delivery_invitation_attempts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_invitation_attempts_actor_time_idx ON public.delivery_invitation_attempts(actor_user_id,attempted_at DESC);
ALTER TABLE public.delivery_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_assignment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_invitation_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delivery_assignments FROM PUBLIC,anon,authenticated;
REVOKE ALL ON public.delivery_assignment_events FROM PUBLIC,anon,authenticated;
REVOKE ALL ON public.delivery_invitation_attempts FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.seller_get_delivery_live_location_v1(p_order_item_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v_result jsonb; v_user uuid:=auth.uid();
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.seller_applications sa JOIN public.user_account_roles r ON r.user_id=sa.user_id AND r.role='seller' AND r.is_active=true WHERE sa.user_id=v_user AND sa.status='approved')
 OR EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN
  RETURN pg_catalog.jsonb_build_object('available',false);
 END IF;
 SELECT pg_catalog.jsonb_build_object('latitude',l.latitude,'longitude',l.longitude,'accuracy_m',l.accuracy_m,'updated_at',l.updated_at,'sharing_stopped',false,'stale',l.updated_at<pg_catalog.now()-interval '5 minutes')
 INTO v_result
 FROM public.delivery_live_locations l
 JOIN public.order_items oi ON oi.id=l.order_item_id
 JOIN public.orders o ON o.id=oi.order_id
 WHERE l.order_item_id=p_order_item_id AND l.buyer_id=o.buyer_id AND l.seller_id=v_user
 AND oi.seller_id=v_user AND l.stopped_at IS NULL
 AND o.status IN ('paid','processing','shipped') AND oi.status IN ('processing','shipped');
 IF v_result IS NULL THEN RETURN pg_catalog.jsonb_build_object('available',false); END IF;
 RETURN pg_catalog.jsonb_build_object('available',true,'location',v_result);
END;
$f$;
REVOKE ALL ON FUNCTION public.seller_get_delivery_live_location_v1(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.seller_get_delivery_live_location_v1(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.seller_get_delivery_assignment_v1(p_order_item_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v_user uuid:=auth.uid(); v_result jsonb;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.seller_applications sa JOIN public.user_account_roles r ON r.user_id=sa.user_id AND r.role='seller' AND r.is_active=true WHERE sa.user_id=v_user AND sa.status='approved')
 OR EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN RAISE EXCEPTION 'Approved seller access required' USING ERRCODE='42501'; END IF;
 UPDATE public.delivery_assignments SET status='expired',invitation_token_hash=NULL,updated_at=pg_catalog.now()
 WHERE order_item_id=p_order_item_id AND seller_id=v_user AND status='pending' AND invitation_expires_at<=pg_catalog.now();
 SELECT pg_catalog.jsonb_build_object('available',true,'assignment_id',a.id,'status',a.status,'expires_at',a.invitation_expires_at,'accepted_at',a.accepted_at,'handover_reported_at',a.handover_reported_at)
 INTO v_result FROM public.delivery_assignments a JOIN public.order_items oi ON oi.id=a.order_item_id
 WHERE a.order_item_id=p_order_item_id AND a.seller_id=v_user AND oi.seller_id=v_user ORDER BY a.created_at DESC LIMIT 1;
 RETURN COALESCE(v_result,pg_catalog.jsonb_build_object('available',false));
END;
$f$;

CREATE OR REPLACE FUNCTION public.seller_create_delivery_assignment_invitation_v1(p_order_item_id uuid,p_expires_in_minutes integer DEFAULT 1440,p_instructions text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v_user uuid:=auth.uid(); v_buyer uuid; v_seller uuid; v_os text; v_is text; v_old public.delivery_assignments%ROWTYPE; v_id uuid; v_token text; v_hash text; v_count integer;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 IF p_order_item_id IS NULL OR p_expires_in_minutes IS NULL OR p_expires_in_minutes NOT BETWEEN 15 AND 10080 OR (p_instructions IS NOT NULL AND length(p_instructions)>1000) THEN RAISE EXCEPTION 'Invalid invitation request'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text,0));
 IF NOT EXISTS(SELECT 1 FROM public.seller_applications sa JOIN public.user_account_roles r ON r.user_id=sa.user_id AND r.role='seller' AND r.is_active=true WHERE sa.user_id=v_user AND sa.status='approved')
 OR EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN RAISE EXCEPTION 'Approved seller access required' USING ERRCODE='42501'; END IF;
 SELECT oi.seller_id,o.buyer_id,o.status,oi.status INTO v_seller,v_buyer,v_os,v_is
 FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE oi.id=p_order_item_id FOR UPDATE OF oi,o;
 IF NOT FOUND OR v_seller<>v_user OR v_os NOT IN ('paid','processing','shipped') OR v_is NOT IN ('processing','shipped') THEN RAISE EXCEPTION 'Order item is not eligible' USING ERRCODE='42501'; END IF;
 SELECT count(*)::integer INTO v_count FROM public.delivery_assignment_events e WHERE e.actor_user_id=v_user AND e.event_type='invitation_created' AND e.created_at>pg_catalog.now()-interval '15 minutes';
 IF v_count>=5 THEN RAISE EXCEPTION 'Invitation creation limit reached'; END IF;
 SELECT * INTO v_old FROM public.delivery_assignments WHERE order_item_id=p_order_item_id AND status IN ('accepted','handover_reported') FOR UPDATE;
 IF FOUND THEN RAISE EXCEPTION 'Revoke the current delivery assignment before inviting another person'; END IF;
 UPDATE public.delivery_assignments SET status='revoked',revoked_at=pg_catalog.now(),invitation_token_hash=NULL,updated_at=pg_catalog.now()
 WHERE order_item_id=p_order_item_id AND status='pending';
 v_token:=pg_catalog.encode(extensions.gen_random_bytes(32),'hex');
 v_hash:=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(v_token,'UTF8'),'sha256'),'hex');
 INSERT INTO public.delivery_assignments(order_item_id,seller_id,buyer_id,invitation_token_hash,status,instructions,invitation_expires_at)
 VALUES(p_order_item_id,v_user,v_buyer,v_hash,'pending',NULLIF(pg_catalog.btrim(p_instructions),''),pg_catalog.now()+pg_catalog.make_interval(mins=>p_expires_in_minutes))
 RETURNING id INTO v_id;
 INSERT INTO public.delivery_assignment_events(assignment_id,actor_user_id,event_type) VALUES(v_id,v_user,'invitation_created');
 RETURN pg_catalog.jsonb_build_object('success',true,'assignment_id',v_id,'invitation_token',v_token,'expires_at',pg_catalog.now()+pg_catalog.make_interval(mins=>p_expires_in_minutes));
END;
$f$;

CREATE OR REPLACE FUNCTION public.seller_revoke_delivery_assignment_v1(p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v_user uuid:=auth.uid(); v_assignment public.delivery_assignments%ROWTYPE;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.seller_applications sa JOIN public.user_account_roles r ON r.user_id=sa.user_id AND r.role='seller' AND r.is_active=true WHERE sa.user_id=v_user AND sa.status='approved') OR EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN RAISE EXCEPTION 'Approved seller access required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_assignment FROM public.delivery_assignments WHERE id=p_assignment_id AND seller_id=v_user FOR UPDATE;
 IF NOT FOUND OR v_assignment.status NOT IN ('pending','accepted','handover_reported') THEN RETURN pg_catalog.jsonb_build_object('success',false); END IF;
 UPDATE public.delivery_assignments SET status='revoked',revoked_at=pg_catalog.now(),invitation_token_hash=NULL,updated_at=pg_catalog.now() WHERE id=p_assignment_id;
 INSERT INTO public.delivery_assignment_events(assignment_id,actor_user_id,event_type) VALUES(p_assignment_id,v_user,'assignment_revoked');
 RETURN pg_catalog.jsonb_build_object('success',true);
END;
$f$;

CREATE OR REPLACE FUNCTION public.delivery_accept_assignment_invitation_v1(p_invitation_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v_user uuid:=auth.uid(); v_a public.delivery_assignments%ROWTYPE; v_hash text; v_attempts integer;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text,1));
 DELETE FROM public.delivery_invitation_attempts WHERE actor_user_id=v_user AND attempted_at<pg_catalog.now()-interval '1 day';
 SELECT count(*)::integer INTO v_attempts FROM public.delivery_invitation_attempts WHERE actor_user_id=v_user AND attempted_at>pg_catalog.now()-interval '15 minutes';
 IF v_attempts>=10 THEN RETURN pg_catalog.jsonb_build_object('success',false,'message','Invitation haipatikani au muda wake umeisha.'); END IF;
 INSERT INTO public.delivery_invitation_attempts(actor_user_id) VALUES(v_user);
 IF p_invitation_token IS NULL OR p_invitation_token !~ '^[0-9a-f]{64}$' THEN RETURN pg_catalog.jsonb_build_object('success',false,'message','Invitation haipatikani au muda wake umeisha.'); END IF;
 v_hash:=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(p_invitation_token,'UTF8'),'sha256'),'hex');
 SELECT * INTO v_a FROM public.delivery_assignments WHERE invitation_token_hash=v_hash FOR UPDATE;
 IF NOT FOUND OR v_a.status<>'pending' OR v_a.invitation_expires_at<=pg_catalog.now() OR v_a.revoked_at IS NOT NULL
 OR v_a.buyer_id=v_user OR v_a.seller_id=v_user
 OR EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN
  RETURN pg_catalog.jsonb_build_object('success',false,'message','Invitation haipatikani au muda wake umeisha.');
 END IF;
 UPDATE public.delivery_assignments SET status='accepted',delivery_person_id=v_user,accepted_at=pg_catalog.now(),invitation_token_hash=NULL,updated_at=pg_catalog.now() WHERE id=v_a.id;
 INSERT INTO public.delivery_assignment_events(assignment_id,actor_user_id,event_type) VALUES(v_a.id,v_user,'invitation_accepted');
 RETURN pg_catalog.jsonb_build_object('success',true,'assignment_id',v_a.id);
END;
$f$;

CREATE OR REPLACE FUNCTION public.delivery_list_my_assignments_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $f$
 SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'assignment_id',a.id,'status',a.status,'accepted_at',a.accepted_at,'handover_reported_at',a.handover_reported_at,
  'instructions',a.instructions,'order_reference',o.order_number,'product_name',oi.product_name,'quantity',oi.quantity,
  'delivery_address',o.delivery_address,'delivery_phone',o.delivery_phone,
  'location',CASE WHEN l.order_item_id IS NOT NULL THEN pg_catalog.jsonb_build_object('latitude',l.latitude,'longitude',l.longitude,'accuracy_m',l.accuracy_m,'updated_at',l.updated_at) ELSE NULL END
 ) ORDER BY a.created_at DESC),'[]'::jsonb)
 FROM public.delivery_assignments a JOIN public.order_items oi ON oi.id=a.order_item_id JOIN public.orders o ON o.id=oi.order_id
 LEFT JOIN public.delivery_live_locations l ON l.order_item_id=oi.id AND l.buyer_id=o.buyer_id AND l.seller_id=a.seller_id AND l.stopped_at IS NULL
 WHERE auth.uid() IS NOT NULL AND a.delivery_person_id=auth.uid() AND a.status IN ('accepted','handover_reported')
 AND o.status IN ('paid','processing','shipped') AND oi.status IN ('processing','shipped')
 AND NOT EXISTS(SELECT 1 FROM public.platform_account_access pa WHERE pa.user_id=auth.uid() AND pa.status='suspended');
$f$;

CREATE OR REPLACE FUNCTION public.delivery_report_handover_v1(p_assignment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v_user uuid:=auth.uid(); v_a public.delivery_assignments%ROWTYPE;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN RAISE EXCEPTION 'Account suspended' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_a FROM public.delivery_assignments WHERE id=p_assignment_id AND delivery_person_id=v_user FOR UPDATE;
 IF NOT FOUND OR v_a.status<>'accepted' THEN RETURN pg_catalog.jsonb_build_object('success',false,'message','Delivery task haipatikani.'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE oi.id=v_a.order_item_id AND oi.status='shipped' AND o.status IN ('paid','processing','shipped')) THEN
  RETURN pg_catalog.jsonb_build_object('success',false,'message','Oda bado haijafikia hatua ya handover.');
 END IF;
 UPDATE public.delivery_assignments SET status='handover_reported',handover_reported_at=pg_catalog.now(),updated_at=pg_catalog.now() WHERE id=p_assignment_id;
 INSERT INTO public.delivery_assignment_events(assignment_id,actor_user_id,event_type) VALUES(p_assignment_id,v_user,'handover_reported');
 -- Handover report does not modify the order, financial review, wallet or payout.
 RETURN pg_catalog.jsonb_build_object('success',true,'status','handover_reported');
END;
$f$;

CREATE OR REPLACE FUNCTION public.selbu_stop_delivery_location_on_item_terminal_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
BEGIN
 IF NEW.status IN ('delivered','cancelled','refunded','expired') THEN
  UPDATE public.delivery_live_locations SET stopped_at=COALESCE(stopped_at,pg_catalog.now()),updated_at=pg_catalog.now() WHERE order_item_id=NEW.id AND stopped_at IS NULL;
  UPDATE public.delivery_assignments SET status='revoked',revoked_at=COALESCE(revoked_at,pg_catalog.now()),invitation_token_hash=NULL,updated_at=pg_catalog.now()
  WHERE order_item_id=NEW.id AND status IN ('pending','accepted','handover_reported');
 END IF;
 RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS selbu_stop_delivery_location_on_item_terminal ON public.order_items;
CREATE TRIGGER selbu_stop_delivery_location_on_item_terminal AFTER UPDATE OF status ON public.order_items
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.selbu_stop_delivery_location_on_item_terminal_v1();

CREATE OR REPLACE FUNCTION public.selbu_stop_delivery_location_on_order_terminal_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
BEGIN
 IF NEW.status IN ('delivered','cancelled','refunded','expired') THEN
  UPDATE public.delivery_live_locations l SET stopped_at=COALESCE(l.stopped_at,pg_catalog.now()),updated_at=pg_catalog.now()
  FROM public.order_items oi WHERE oi.order_id=NEW.id AND l.order_item_id=oi.id AND l.stopped_at IS NULL;
  UPDATE public.delivery_assignments a SET status='revoked',revoked_at=COALESCE(a.revoked_at,pg_catalog.now()),invitation_token_hash=NULL,updated_at=pg_catalog.now()
  FROM public.order_items oi WHERE oi.order_id=NEW.id AND a.order_item_id=oi.id AND a.status IN ('pending','accepted','handover_reported');
 END IF;
 RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS selbu_stop_delivery_location_on_order_terminal ON public.orders;
CREATE TRIGGER selbu_stop_delivery_location_on_order_terminal AFTER UPDATE OF status ON public.orders
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.selbu_stop_delivery_location_on_order_terminal_v1();

-- Disable the legacy caller-controlled bearer-token flow and public GPS resolver.
REVOKE ALL ON FUNCTION public.create_delivery_tracking_token_v1(uuid,text,timestamptz,boolean) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.resolve_public_delivery_tracking_v1(text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.seller_get_delivery_assignment_v1(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.seller_create_delivery_assignment_invitation_v1(uuid,integer,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.seller_revoke_delivery_assignment_v1(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.delivery_accept_assignment_invitation_v1(text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.delivery_list_my_assignments_v1() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.delivery_report_handover_v1(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.seller_get_delivery_assignment_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.seller_create_delivery_assignment_invitation_v1(uuid,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.seller_revoke_delivery_assignment_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_accept_assignment_invitation_v1(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_list_my_assignments_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_report_handover_v1(uuid) TO authenticated;
COMMENT ON TABLE public.delivery_assignments IS 'Order-scoped courier assignments. Only token hashes are stored; no direct browser table access.';
COMMIT;
