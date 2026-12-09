-- Allow a deactivated seller to submit a fresh application without creating
-- another identity. Approval remains an administrator-controlled transition.
CREATE OR REPLACE FUNCTION public.account_request_seller_reactivation_v1(
  p_business_name text,
  p_phone text DEFAULT NULL,
  p_business_description text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_application_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = v_user AND r.role = 'seller' AND r.is_active = false
  ) THEN
    RAISE EXCEPTION 'A deactivated seller account is required for reapplication.' USING ERRCODE = '42501';
  END IF;
  IF p_business_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_business_name)) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'Business name must contain between 2 and 160 characters.' USING ERRCODE = '22023';
  END IF;
  IF p_phone IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_phone)) > 40 THEN
    RAISE EXCEPTION 'Phone number is too long.' USING ERRCODE = '22023';
  END IF;
  IF p_business_description IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_business_description)) > 2000 THEN
    RAISE EXCEPTION 'Business description is too long.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.set_config('selbu.seller_reactivation','true',true);

  UPDATE public.seller_applications
  SET business_name = pg_catalog.btrim(p_business_name),
      phone = NULLIF(pg_catalog.btrim(COALESCE(p_phone,'')), ''),
      business_description = NULLIF(pg_catalog.btrim(COALESCE(p_business_description,'')), ''),
      status = 'pending',
      updated_at = pg_catalog.now()
  WHERE user_id = v_user
    AND status IN ('approved','rejected')
  RETURNING id INTO v_application_id;

  IF v_application_id IS NULL THEN
    RAISE EXCEPTION 'Seller application was not found or is already pending.' USING ERRCODE = 'P0002';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'application_id', v_application_id,
    'status', 'pending',
    'message', 'Seller reactivation request submitted for review.'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.account_request_seller_reactivation_v1(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_request_seller_reactivation_v1(text,text,text) TO authenticated;
