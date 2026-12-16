-- Safe read-only status for the current user's Order PIN; never returns the hash.
BEGIN;
CREATE OR REPLACE FUNCTION public.buyer_get_delivery_confirmation_pin_status_v1()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $function$
DECLARE v_user uuid:=auth.uid(); v_expiry timestamptz; v_locked timestamptz;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='28000'; END IF;
 SELECT pin_expires_at,locked_until INTO v_expiry,v_locked
 FROM public.buyer_delivery_confirmation_credentials WHERE user_id=v_user;
 IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('is_set',false,'is_expired',false,'is_locked',false); END IF;
 RETURN pg_catalog.jsonb_build_object(
  'is_set',true,
  'is_expired',v_expiry<=pg_catalog.now(),
  'is_locked',v_locked IS NOT NULL AND v_locked>pg_catalog.now(),
  'expires_at',v_expiry
 );
END;
$function$;
REVOKE ALL ON FUNCTION public.buyer_get_delivery_confirmation_pin_status_v1() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.buyer_get_delivery_confirmation_pin_status_v1() TO authenticated;
COMMIT;
