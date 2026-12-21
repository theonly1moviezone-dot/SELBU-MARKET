-- Preserve existing credentials and confirmation RPCs. PIN history is never exposed to clients.
BEGIN;
CREATE TABLE public.buyer_delivery_pin_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.buyer_delivery_pin_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.buyer_delivery_pin_history FROM PUBLIC, anon, authenticated;

CREATE TABLE public.buyer_delivery_pin_reset_grants (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
ALTER TABLE public.buyer_delivery_pin_reset_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.buyer_delivery_pin_reset_grants FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.buyer_delivery_pin_reset_grants TO service_role;

CREATE FUNCTION public.buyer_delivery_pin_was_used_v1(p_user uuid, p_pin text, p_hash text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','extensions','pg_temp'
AS $$
 SELECT (p_hash IS NOT NULL AND extensions.crypt(p_pin,p_hash)=p_hash)
 OR EXISTS (SELECT 1 FROM public.buyer_delivery_pin_history h
            WHERE h.user_id=p_user AND extensions.crypt(p_pin,h.pin_hash)=h.pin_hash);
$$;
REVOKE ALL ON FUNCTION public.buyer_delivery_pin_was_used_v1(uuid,text,text) FROM PUBLIC, anon, authenticated;

DROP FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text,text);
CREATE FUNCTION public.buyer_set_delivery_confirmation_pin_v1(p_pin text, p_current_pin text, p_confirm_pin text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','extensions','pg_temp'
AS $$
DECLARE v_user uuid:=auth.uid(); v_credential public.buyer_delivery_confirmation_credentials%ROWTYPE;
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' OR p_confirm_pin IS DISTINCT FROM p_pin THEN
   RETURN jsonb_build_object('success',false,'code','invalid_new_pin');
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text,0));
 SELECT * INTO v_credential FROM public.buyer_delivery_confirmation_credentials
 WHERE user_id=v_user FOR UPDATE;
 IF FOUND THEN
   IF v_credential.locked_until > now() THEN
     RETURN jsonb_build_object('success',false,'code','temporarily_locked');
   END IF;
   IF v_credential.locked_until IS NOT NULL AND v_credential.locked_until <= now() THEN
     UPDATE public.buyer_delivery_confirmation_credentials SET failed_attempts=0,locked_until=NULL WHERE user_id=v_user;
     v_credential.failed_attempts:=0;
   END IF;
   IF p_current_pin IS NULL OR p_current_pin !~ '^[0-9]{6}$'
      OR extensions.crypt(p_current_pin,v_credential.pin_hash) <> v_credential.pin_hash THEN
     UPDATE public.buyer_delivery_confirmation_credentials
     SET failed_attempts=failed_attempts+1,
         locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE locked_until END,
         updated_at=now() WHERE user_id=v_user;
     RETURN jsonb_build_object('success',false,'code','current_pin_invalid');
   END IF;
   IF public.buyer_delivery_pin_was_used_v1(v_user,p_pin,v_credential.pin_hash) THEN
     RETURN jsonb_build_object('success',false,'code','pin_reused');
   END IF;
   INSERT INTO public.buyer_delivery_pin_history(user_id,pin_hash) VALUES(v_user,v_credential.pin_hash);
 END IF;
 INSERT INTO public.buyer_delivery_confirmation_credentials(user_id,pin_hash,pin_expires_at,failed_attempts,locked_until,updated_at)
 VALUES(v_user,extensions.crypt(p_pin,extensions.gen_salt('bf',12)),now()+interval '365 days',0,NULL,now())
 ON CONFLICT(user_id) DO UPDATE SET pin_hash=EXCLUDED.pin_hash,pin_expires_at=EXCLUDED.pin_expires_at,
 failed_attempts=0,locked_until=NULL,updated_at=now();
 RETURN jsonb_build_object('success',true,'expires_at',now()+interval '365 days');
END;
$$;
REVOKE ALL ON FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text,text,text) TO authenticated;

-- Only the server can issue grants after a fresh provider verification.
CREATE FUNCTION public.buyer_reset_delivery_pin_verified_v1(p_user uuid,p_token_hash text,p_pin text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','extensions','pg_temp'
AS $$
DECLARE v_credential public.buyer_delivery_confirmation_credentials%ROWTYPE;
BEGIN
 IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' THEN RETURN jsonb_build_object('success',false,'code','invalid_new_pin'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 DELETE FROM public.buyer_delivery_pin_reset_grants
 WHERE token_hash=p_token_hash AND user_id=p_user AND expires_at>now();
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'code','verification_required'); END IF;
 SELECT * INTO v_credential FROM public.buyer_delivery_confirmation_credentials WHERE user_id=p_user FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'code','pin_not_set'); END IF;
 IF public.buyer_delivery_pin_was_used_v1(p_user,p_pin,v_credential.pin_hash) THEN
   RETURN jsonb_build_object('success',false,'code','pin_reused');
 END IF;
 INSERT INTO public.buyer_delivery_pin_history(user_id,pin_hash) VALUES(p_user,v_credential.pin_hash);
 UPDATE public.buyer_delivery_confirmation_credentials
 SET pin_hash=extensions.crypt(p_pin,extensions.gen_salt('bf',12)),
 pin_expires_at=now()+interval '365 days',failed_attempts=0,locked_until=NULL,updated_at=now()
 WHERE user_id=p_user;
 RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.buyer_reset_delivery_pin_verified_v1(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.buyer_reset_delivery_pin_verified_v1(uuid,text,text) TO service_role;
COMMIT;
