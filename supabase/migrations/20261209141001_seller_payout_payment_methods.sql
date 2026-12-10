-- SELBU MARKET: encrypted seller payout destinations with Premium entitlement enforcement.
-- Payment destinations are configuration only; this migration does not initiate transfers.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

DO $vault$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets
    WHERE name = 'selbu_seller_payout_encryption_key'
  ) THEN
    PERFORM vault.create_secret(
      pg_catalog.encode(extensions.gen_random_bytes(32), 'hex'),
      'selbu_seller_payout_encryption_key',
      'Encryption key for seller payout destination account numbers.'
    );
  END IF;
END;
$vault$;

CREATE TABLE IF NOT EXISTS public.seller_payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  method_type text NOT NULL CHECK (method_type IN ('mobile_money', 'lipa_namba', 'bank_account')),
  provider text NOT NULL CHECK (length(trim(provider)) BETWEEN 2 AND 100),
  account_number_ciphertext bytea NOT NULL,
  account_last4 text NOT NULL CHECK (length(account_last4) BETWEEN 2 AND 4),
  account_holder_name text NOT NULL CHECK (length(trim(account_holder_name)) BETWEEN 2 AND 120),
  is_active boolean NOT NULL DEFAULT true,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seller_payment_methods_one_type_per_seller UNIQUE (seller_id, method_type)
);

CREATE INDEX IF NOT EXISTS seller_payment_methods_seller_idx
  ON public.seller_payment_methods (seller_id, method_type);

CREATE UNIQUE INDEX IF NOT EXISTS seller_payment_methods_one_primary_idx
  ON public.seller_payment_methods (seller_id)
  WHERE is_primary = true;

ALTER TABLE public.seller_payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sellers can read own payout method metadata" ON public.seller_payment_methods;
CREATE POLICY "Sellers can read own payout method metadata"
  ON public.seller_payment_methods
  FOR SELECT TO authenticated
  USING (seller_id = (SELECT auth.uid()));

REVOKE ALL ON public.seller_payment_methods FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.seller_payment_methods TO postgres, service_role;

CREATE OR REPLACE FUNCTION private.get_seller_payment_methods()
RETURNS TABLE (
  id uuid,
  method_type text,
  provider text,
  account_holder_name text,
  account_last4 text,
  is_active boolean,
  is_primary boolean,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_uid AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'An approved seller account is required.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT m.id, m.method_type, m.provider, m.account_holder_name,
         m.account_last4, m.is_active, m.is_primary, m.updated_at
  FROM public.seller_payment_methods m
  WHERE m.seller_id = v_uid
  ORDER BY CASE m.method_type
    WHEN 'mobile_money' THEN 1
    WHEN 'lipa_namba' THEN 2
    ELSE 3
  END;
END;
$function$;

CREATE OR REPLACE FUNCTION private.save_seller_payment_method(
  p_method_type text,
  p_provider text,
  p_account_number text,
  p_account_holder_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := lower(trim(coalesce(p_method_type, '')));
  v_provider text := lower(trim(coalesce(p_provider, '')));
  v_number text := nullif(regexp_replace(coalesce(p_account_number, ''), '\s+', '', 'g'), '');
  v_holder text := trim(coalesce(p_account_holder_name, ''));
  v_key text;
  v_existing public.seller_payment_methods%ROWTYPE;
  v_is_new boolean;
  v_last4 text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_uid AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'An approved seller account is required.' USING ERRCODE = '42501';
  END IF;

  IF v_type NOT IN ('mobile_money', 'lipa_namba', 'bank_account') THEN
    RAISE EXCEPTION 'Unsupported payout method.' USING ERRCODE = '22023';
  END IF;

  IF v_provider = '' OR length(v_provider) > 100
     OR length(v_holder) < 2 OR length(v_holder) > 120 THEN
    RAISE EXCEPTION 'Please provide a valid provider and account holder name.' USING ERRCODE = '22023';
  END IF;

  IF v_type IN ('lipa_namba', 'bank_account') AND NOT EXISTS (
    SELECT 1
    FROM public.premium_subscriptions ps
    WHERE ps.seller_id = v_uid
      AND ps.status = 'active'
      AND ps.starts_at <= now()
      AND ps.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'An active Premium subscription is required for this payout method.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.seller_payment_methods m
  WHERE m.seller_id = v_uid AND m.method_type = v_type
  FOR UPDATE;
  v_is_new := NOT FOUND;

  IF v_number IS NULL AND v_is_new THEN
    RAISE EXCEPTION 'Account number is required.' USING ERRCODE = '22023';
  END IF;

  IF v_number IS NOT NULL THEN
    IF v_type = 'mobile_money' AND v_number !~ '^\+255[67][0-9]{8}$' THEN
      RAISE EXCEPTION 'Use a valid Tanzania mobile number, for example +2557XXXXXXXX.'
        USING ERRCODE = '22023';
    END IF;
    IF v_type IN ('lipa_namba', 'bank_account')
       AND (length(v_number) < 4 OR length(v_number) > 34
            OR v_number !~ '^[A-Za-z0-9./-]+$') THEN
      RAISE EXCEPTION 'The account number format is invalid.' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT ds.decrypted_secret INTO v_key
  FROM vault.decrypted_secrets ds
  WHERE ds.name = 'selbu_seller_payout_encryption_key'
  LIMIT 1;

  IF v_key IS NULL THEN
    RAISE EXCEPTION 'Payout encryption is not configured. Contact SELBU support.'
      USING ERRCODE = '55000';
  END IF;

  IF v_number IS NOT NULL THEN
    v_last4 := right(v_number, 4);
  ELSE
    v_last4 := v_existing.account_last4;
  END IF;

  IF v_is_new THEN
    INSERT INTO public.seller_payment_methods (
      seller_id, method_type, provider, account_number_ciphertext,
      account_last4, account_holder_name, is_active, is_primary
    )
    VALUES (
      v_uid, v_type, v_provider,
      extensions.pgp_sym_encrypt(v_number, v_key, 'cipher-algo=aes256'),
      v_last4, v_holder, true,
      NOT EXISTS (
        SELECT 1 FROM public.seller_payment_methods m
        WHERE m.seller_id = v_uid AND m.is_primary = true
      )
    );
  ELSE
    UPDATE public.seller_payment_methods
    SET provider = v_provider,
        account_number_ciphertext = CASE
          WHEN v_number IS NULL THEN v_existing.account_number_ciphertext
          ELSE extensions.pgp_sym_encrypt(v_number, v_key, 'cipher-algo=aes256')
        END,
        account_last4 = v_last4,
        account_holder_name = v_holder,
        updated_at = now()
    WHERE id = v_existing.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'method_type', v_type,
    'account_last4', v_last4,
    'message', 'Payout details saved securely.'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION private.set_seller_payment_method_state(
  p_method_id uuid,
  p_is_active boolean,
  p_is_primary boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_method public.seller_payment_methods%ROWTYPE;
  v_premium boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_method
  FROM public.seller_payment_methods m
  WHERE m.id = p_method_id AND m.seller_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout method not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.premium_subscriptions ps
    WHERE ps.seller_id = v_uid AND ps.status = 'active'
      AND ps.starts_at <= now() AND ps.expires_at > now()
  ) INTO v_premium;

  IF v_method.method_type IN ('lipa_namba', 'bank_account')
     AND (coalesce(p_is_active, false) OR coalesce(p_is_primary, false))
     AND NOT v_premium THEN
    RAISE EXCEPTION 'An active Premium subscription is required to enable this method.'
      USING ERRCODE = '42501';
  END IF;

  IF coalesce(p_is_primary, false) AND NOT coalesce(p_is_active, false) THEN
    RAISE EXCEPTION 'An inactive payout method cannot be the primary destination.'
      USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_is_primary, false) THEN
    UPDATE public.seller_payment_methods
    SET is_primary = false, updated_at = now()
    WHERE seller_id = v_uid AND is_primary = true AND id <> p_method_id;
  END IF;

  UPDATE public.seller_payment_methods
  SET is_active = coalesce(p_is_active, false),
      is_primary = CASE
        WHEN coalesce(p_is_primary, false) THEN true
        WHEN NOT coalesce(p_is_active, false) THEN false
        ELSE is_primary
      END,
      updated_at = now()
  WHERE id = p_method_id AND seller_id = v_uid;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION private.delete_seller_payment_method(p_method_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.seller_payment_methods
  WHERE id = p_method_id AND seller_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout method not found.' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION private.disable_expired_premium_payout_methods()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status <> 'active' OR NEW.expires_at IS NULL OR NEW.expires_at <= now() THEN
    UPDATE public.seller_payment_methods
    SET is_active = false, is_primary = false, updated_at = now()
    WHERE seller_id = NEW.seller_id
      AND method_type IN ('lipa_namba', 'bank_account')
      AND (is_active = true OR is_primary = true);
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS disable_expired_premium_payout_methods
  ON public.premium_subscriptions;
CREATE TRIGGER disable_expired_premium_payout_methods
AFTER UPDATE OF status, expires_at ON public.premium_subscriptions
FOR EACH ROW
EXECUTE FUNCTION private.disable_expired_premium_payout_methods();

-- Public RPC wrappers remain SECURITY INVOKER. The privileged implementation lives
-- in the non-exposed private schema and validates auth.uid() on every operation.
CREATE OR REPLACE FUNCTION public.get_seller_payment_methods()
RETURNS TABLE (
  id uuid, method_type text, provider text, account_holder_name text,
  account_last4 text, is_active boolean, is_primary boolean, updated_at timestamptz
)
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT * FROM private.get_seller_payment_methods();
$function$;

CREATE OR REPLACE FUNCTION public.save_seller_payment_method(
  p_method_type text, p_provider text, p_account_number text, p_account_holder_name text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.save_seller_payment_method(
    p_method_type, p_provider, p_account_number, p_account_holder_name
  );
$function$;

CREATE OR REPLACE FUNCTION public.set_seller_payment_method_state(
  p_method_id uuid, p_is_active boolean, p_is_primary boolean
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.set_seller_payment_method_state(
    p_method_id, p_is_active, p_is_primary
  );
$function$;

CREATE OR REPLACE FUNCTION public.delete_seller_payment_method(p_method_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.delete_seller_payment_method(p_method_id);
$function$;

REVOKE ALL ON FUNCTION private.get_seller_payment_methods() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.save_seller_payment_method(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.set_seller_payment_method_state(uuid,boolean,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.delete_seller_payment_method(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_seller_payment_methods() TO authenticated;
GRANT EXECUTE ON FUNCTION private.save_seller_payment_method(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.set_seller_payment_method_state(uuid,boolean,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION private.delete_seller_payment_method(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_seller_payment_methods() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_seller_payment_method(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_seller_payment_method_state(uuid,boolean,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_seller_payment_method(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_seller_payment_methods() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_seller_payment_method(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_seller_payment_method_state(uuid,boolean,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_seller_payment_method(uuid) TO authenticated;
