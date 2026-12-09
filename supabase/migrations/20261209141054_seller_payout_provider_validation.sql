-- Tighten provider allowlists and seller-state checks for payout destination RPCs.

CREATE OR REPLACE FUNCTION private.save_seller_payment_method(
  p_method_type text, p_provider text, p_account_number text, p_account_holder_name text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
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
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.seller_applications sa WHERE sa.user_id = v_uid AND sa.status = 'approved') THEN
    RAISE EXCEPTION 'An approved seller account is required.' USING ERRCODE = '42501';
  END IF;
  IF v_type NOT IN ('mobile_money', 'lipa_namba', 'bank_account') THEN
    RAISE EXCEPTION 'Unsupported payout method.' USING ERRCODE = '22023';
  END IF;
  IF v_provider = '' OR length(v_provider) > 100 OR length(v_holder) < 2 OR length(v_holder) > 120 THEN
    RAISE EXCEPTION 'Please provide a valid provider and account holder name.' USING ERRCODE = '22023';
  END IF;

  IF v_type IN ('mobile_money', 'lipa_namba')
     AND v_provider NOT IN ('mpesa', 'airtel_money', 'mixx_by_yas', 'halopesa', 't_pesa', 'azam_pesa') THEN
    RAISE EXCEPTION 'Unsupported Tanzania mobile money provider.' USING ERRCODE = '22023';
  END IF;
  IF v_type = 'bank_account'
     AND v_provider NOT IN (
       'absa', 'access_bank', 'akiba', 'amana', 'azania', 'boa', 'baroda', 'boi',
       'china_dasheng', 'citibank', 'cooperative', 'crdb', 'dcb', 'dtb', 'ecobank',
       'equity', 'exim', 'gtbank', 'habib', 'im', 'icb', 'kcb', 'letshego',
       'mkombozi', 'mwalimu', 'mwanga_hakika', 'nbc', 'nmb', 'ncba', 'pbz',
       'stanbic', 'scb', 'tcb', 'uba'
     ) THEN
    RAISE EXCEPTION 'Unsupported bank selection.' USING ERRCODE = '22023';
  END IF;

  IF v_type IN ('lipa_namba', 'bank_account') AND NOT EXISTS (
    SELECT 1 FROM public.premium_subscriptions ps WHERE ps.seller_id = v_uid
      AND ps.status = 'active' AND ps.starts_at <= now() AND ps.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'An active Premium subscription is required for this payout method.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing FROM public.seller_payment_methods m
  WHERE m.seller_id = v_uid AND m.method_type = v_type FOR UPDATE;
  v_is_new := NOT FOUND;

  IF v_number IS NULL AND v_is_new THEN
    RAISE EXCEPTION 'Account number is required.' USING ERRCODE = '22023';
  END IF;
  IF v_number IS NOT NULL THEN
    IF v_type = 'mobile_money' AND v_number !~ '^\+255[67][0-9]{8}$' THEN
      RAISE EXCEPTION 'Use a valid Tanzania mobile number, for example +2557XXXXXXXX.' USING ERRCODE = '22023';
    END IF;
    IF v_type IN ('lipa_namba', 'bank_account')
       AND (length(v_number) < 4 OR length(v_number) > 34 OR v_number !~ '^[A-Za-z0-9./-]+$') THEN
      RAISE EXCEPTION 'The account number format is invalid.' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT ds.decrypted_secret INTO v_key FROM vault.decrypted_secrets ds
  WHERE ds.name = 'selbu_seller_payout_encryption_key' LIMIT 1;
  IF v_key IS NULL THEN
    RAISE EXCEPTION 'Payout encryption is not configured. Contact SELBU support.' USING ERRCODE = '55000';
  END IF;

  v_last4 := CASE WHEN v_number IS NOT NULL THEN right(v_number, 4) ELSE v_existing.account_last4 END;
  IF v_is_new THEN
    INSERT INTO public.seller_payment_methods (
      seller_id, method_type, provider, account_number_ciphertext, account_last4,
      account_holder_name, is_active, is_primary
    ) VALUES (
      v_uid, v_type, v_provider, extensions.pgp_sym_encrypt(v_number, v_key, 'cipher-algo=aes256'),
      v_last4, v_holder, true,
      NOT EXISTS (SELECT 1 FROM public.seller_payment_methods m WHERE m.seller_id = v_uid AND m.is_primary = true)
    );
  ELSE
    UPDATE public.seller_payment_methods
    SET provider = v_provider,
        account_number_ciphertext = CASE WHEN v_number IS NULL THEN v_existing.account_number_ciphertext
          ELSE extensions.pgp_sym_encrypt(v_number, v_key, 'cipher-algo=aes256') END,
        account_last4 = v_last4, account_holder_name = v_holder, updated_at = now()
    WHERE id = v_existing.id;
  END IF;

  RETURN jsonb_build_object('success', true, 'method_type', v_type, 'account_last4', v_last4,
    'message', 'Payout details saved securely.');
END;
$function$;

CREATE OR REPLACE FUNCTION private.set_seller_payment_method_state(
  p_method_id uuid, p_is_active boolean, p_is_primary boolean
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_method public.seller_payment_methods%ROWTYPE;
  v_premium boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.seller_applications sa WHERE sa.user_id = v_uid AND sa.status = 'approved') THEN
    RAISE EXCEPTION 'An approved seller account is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_method FROM public.seller_payment_methods m
  WHERE m.id = p_method_id AND m.seller_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payout method not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.premium_subscriptions ps WHERE ps.seller_id = v_uid
      AND ps.status = 'active' AND ps.starts_at <= now() AND ps.expires_at > now()
  ) INTO v_premium;
  IF v_method.method_type IN ('lipa_namba', 'bank_account')
     AND (coalesce(p_is_active, false) OR coalesce(p_is_primary, false)) AND NOT v_premium THEN
    RAISE EXCEPTION 'An active Premium subscription is required to enable this method.' USING ERRCODE = '42501';
  END IF;
  IF coalesce(p_is_primary, false) AND NOT coalesce(p_is_active, false) THEN
    RAISE EXCEPTION 'An inactive payout method cannot be the primary destination.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_is_primary, false) THEN
    UPDATE public.seller_payment_methods SET is_primary = false, updated_at = now()
    WHERE seller_id = v_uid AND is_primary = true AND id <> p_method_id;
  END IF;
  UPDATE public.seller_payment_methods
  SET is_active = coalesce(p_is_active, false),
      is_primary = CASE WHEN coalesce(p_is_primary, false) THEN true
        WHEN NOT coalesce(p_is_active, false) THEN false ELSE is_primary END,
      updated_at = now()
  WHERE id = p_method_id AND seller_id = v_uid;
  RETURN jsonb_build_object('success', true);
END;
$function$;
