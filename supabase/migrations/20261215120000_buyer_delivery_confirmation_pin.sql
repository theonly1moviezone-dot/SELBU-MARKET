-- Buyer-controlled receipt PIN, idempotent confirmation wrapper, and strict RPC boundary.
-- Additive only: preserves the established order_items/order_status_history/payout lifecycle.
CREATE TABLE IF NOT EXISTS public.buyer_delivery_confirmation_credentials (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  pin_expires_at timestamptz NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.buyer_delivery_confirmation_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.buyer_delivery_confirmation_credentials FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.buyer_delivery_confirmation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (buyer_id, idempotency_key)
);
ALTER TABLE public.buyer_delivery_confirmation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.buyer_delivery_confirmation_requests FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.buyer_set_delivery_confirmation_pin_v1(p_pin text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions', 'pg_temp'
AS $$
DECLARE v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'PIN lazima iwe na tarakimu sita.';
  END IF;
  INSERT INTO public.buyer_delivery_confirmation_credentials(user_id,pin_hash,pin_expires_at,failed_attempts,locked_until,updated_at)
  VALUES(v_user, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)), now() + interval '365 days', 0, NULL, now())
  ON CONFLICT(user_id) DO UPDATE SET
    pin_hash=EXCLUDED.pin_hash, pin_expires_at=EXCLUDED.pin_expires_at,
    failed_attempts=0, locked_until=NULL, updated_at=now();
  RETURN jsonb_build_object('success',true,'expires_at',now() + interval '365 days');
END;
$$;

CREATE OR REPLACE FUNCTION public.buyer_confirm_order_item_delivery_with_pin_v1(
  p_order_item_id uuid, p_pin text, p_idempotency_key uuid
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.buyer_confirm_order_item_delivery_with_pin_v1(uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_set_delivery_confirmation_pin_v1(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.buyer_confirm_order_item_delivery_with_pin_v1(uuid,text,uuid) TO authenticated;

-- Prevent bypassing the PIN wrapper through the legacy browser RPC.
REVOKE ALL ON FUNCTION public.buyer_confirm_order_item_delivery(uuid) FROM PUBLIC, anon, authenticated;
