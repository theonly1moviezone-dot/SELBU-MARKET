-- Require a verified email or phone before binding an account to a delivery assignment.
BEGIN;
CREATE OR REPLACE FUNCTION public.delivery_accept_assignment_invitation_v2(p_invitation_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_user uuid:=auth.uid(); v_assignment public.delivery_assignments%ROWTYPE; v_hash text; v_attempts integer;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=v_user AND (u.email_confirmed_at IS NOT NULL OR u.phone_confirmed_at IS NOT NULL)) THEN
  RETURN pg_catalog.jsonb_build_object('success',false,'message','Invitation haipatikani au muda wake umeisha.');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text,1));
 DELETE FROM public.delivery_invitation_attempts WHERE actor_user_id=v_user AND attempted_at<pg_catalog.now()-interval '1 day';
 SELECT count(*)::integer INTO v_attempts FROM public.delivery_invitation_attempts WHERE actor_user_id=v_user AND attempted_at>pg_catalog.now()-interval '15 minutes';
 IF v_attempts>=10 THEN RETURN pg_catalog.jsonb_build_object('success',false,'message','Invitation haipatikani au muda wake umeisha.'); END IF;
 INSERT INTO public.delivery_invitation_attempts(actor_user_id) VALUES(v_user);
 IF p_invitation_token IS NULL OR p_invitation_token !~ '^[0-9a-f]{64}$' THEN RETURN pg_catalog.jsonb_build_object('success',false,'message','Invitation haipatikani au muda wake umeisha.'); END IF;
 v_hash:=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(p_invitation_token,'UTF8'),'sha256'),'hex');
 SELECT * INTO v_assignment FROM public.delivery_assignments WHERE invitation_token_hash=v_hash FOR UPDATE;
 IF NOT FOUND OR v_assignment.status<>'pending' OR v_assignment.invitation_expires_at<=pg_catalog.now()
 OR v_assignment.revoked_at IS NOT NULL OR v_assignment.buyer_id=v_user OR v_assignment.seller_id=v_user
 OR EXISTS(SELECT 1 FROM public.platform_account_access a WHERE a.user_id=v_user AND a.status='suspended') THEN
  RETURN pg_catalog.jsonb_build_object('success',false,'message','Invitation haipatikani au muda wake umeisha.');
 END IF;
 UPDATE public.delivery_assignments SET status='accepted',delivery_person_id=v_user,accepted_at=pg_catalog.now(),invitation_token_hash=NULL,updated_at=pg_catalog.now() WHERE id=v_assignment.id;
 INSERT INTO public.delivery_assignment_events(assignment_id,actor_user_id,event_type) VALUES(v_assignment.id,v_user,'invitation_accepted');
 RETURN pg_catalog.jsonb_build_object('success',true,'assignment_id',v_assignment.id);
END;
$function$;
REVOKE ALL ON FUNCTION public.delivery_accept_assignment_invitation_v1(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.delivery_accept_assignment_invitation_v2(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delivery_accept_assignment_invitation_v2(text) TO authenticated;
COMMIT;
