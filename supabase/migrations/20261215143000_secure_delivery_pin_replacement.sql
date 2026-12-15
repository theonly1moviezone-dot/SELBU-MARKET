-- Require the existing delivery PIN before replacement. Serialize first-time setup and replacements.
DROP FUNCTION IF EXISTS public.buyer_set_delivery_confirmation_pin_v1(text);
CREATE OR REPLACE FUNCTION public.buyer_set_delivery_confirmation_pin_v1(
  p_pin text,
  p_current_pin text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_credential public.buyer_delivery_confirmation_credentials%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object('success', false, 'code', 'invalid_new_pin');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  SELECT * INTO v_credential
  FROM public.buyer_delivery_confirmation_credentials
  WHERE user_id = v_user
  FOR UPDATE;

  IF FOUND THEN
    IF v_credential.locked_until IS NOT NULL AND v_credential.locked_until > now() THEN
      RETURN jsonb_build_object('success', false, 'code', 'temporarily_locked');
    END IF;
    IF p_current_pin IS NULL OR p_current_pin !~ '^[0-9]{6}$'
       OR v_credential.pin_hash <> extensions.crypt(p_current_pin, v_credential.pin_hash) THEN
      UPDATE public.buyer_delivery_confirmation_credentials
      SET failed_attempts = failed_attempts + 1,
          locked_until = CASE WHEN failed_attempts + 1 >= 5
            THEN now() + interval '15 minutes' ELSE locked_until END,
          updated_at = now()
      WHERE user_id = v_user;
      RETURN jsonb_build_object('success', false, 'code', 'current_pin_invalid');
    END IF;
  END IF;

  INSERT INTO public.buyer_delivery_confirmation_credentials(
    user_id, pin_hash, pin_expires_at, failed_attempts, locked_until, updated_at
  )
  VALUES (
    v_user, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)),
    now() + interval '365 days', 0, NULL, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    pin_hash = EXCLUDED.pin_hash,
    pin_expires_at = EXCLUDED.pin_expires_at,
    failed_attempts = 0,
    locked_until = NULL,
    updated_at = now();

  RETURN jsonb_build_object('success', true, 'expires_at', now() + interval '365 days');
END;
$$;

REVOKE ALL ON FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text) FROM PUBLIC, anon, authenticated;
