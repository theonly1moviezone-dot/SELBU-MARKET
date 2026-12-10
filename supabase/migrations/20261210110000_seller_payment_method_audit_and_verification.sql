-- Add verification state and a tamper-resistant metadata-only audit trail for seller payout destinations.
-- Verification can only be changed by a trusted service-role backend. No payment transfer is initiated here.

ALTER TABLE public.seller_payment_methods
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS verified_at timestamptz;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.seller_payment_methods'::regclass
      AND conname = 'seller_payment_methods_verification_status_check'
  ) THEN
    ALTER TABLE public.seller_payment_methods
      ADD CONSTRAINT seller_payment_methods_verification_status_check
      CHECK (verification_status IN ('pending', 'verified', 'rejected'));
  END IF;
END;
$constraint$;

CREATE TABLE IF NOT EXISTS public.seller_payment_method_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seller_id uuid NOT NULL,
  method_id uuid,
  actor_id uuid,
  actor_role text NOT NULL DEFAULT 'unknown',
  event_type text NOT NULL CHECK (event_type IN ('created', 'updated', 'deleted')),
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seller_payment_method_audit_seller_created_idx
  ON public.seller_payment_method_audit (seller_id, created_at DESC);

ALTER TABLE public.seller_payment_method_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seller_payment_method_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.seller_payment_method_audit TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.seller_payment_method_audit_id_seq TO service_role;

CREATE OR REPLACE FUNCTION private.audit_seller_payment_method_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_seller_id uuid;
  v_method_id uuid;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    v_old := jsonb_build_object(
      'method_type', OLD.method_type,
      'provider', OLD.provider,
      'account_holder_name', OLD.account_holder_name,
      'account_last4', OLD.account_last4,
      'is_active', OLD.is_active,
      'is_primary', OLD.is_primary,
      'verification_status', OLD.verification_status
    );
    v_seller_id := OLD.seller_id;
    v_method_id := OLD.id;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_new := jsonb_build_object(
      'method_type', NEW.method_type,
      'provider', NEW.provider,
      'account_holder_name', NEW.account_holder_name,
      'account_last4', NEW.account_last4,
      'is_active', NEW.is_active,
      'is_primary', NEW.is_primary,
      'verification_status', NEW.verification_status
    );
    v_seller_id := NEW.seller_id;
    v_method_id := NEW.id;
  END IF;

  INSERT INTO public.seller_payment_method_audit (
    seller_id, method_id, actor_id, actor_role, event_type, before_state, after_state
  ) VALUES (
    v_seller_id, v_method_id, auth.uid(), coalesce(auth.role(), 'unknown'),
    CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'UPDATE' THEN 'updated' ELSE 'deleted' END, v_old, v_new
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.audit_seller_payment_method_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS seller_payment_method_audit_trigger ON public.seller_payment_methods;
CREATE TRIGGER seller_payment_method_audit_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.seller_payment_methods
FOR EACH ROW EXECUTE FUNCTION private.audit_seller_payment_method_change();

-- Recreate the read RPC to expose only masked metadata plus a backend-controlled verification state.
DROP FUNCTION IF EXISTS public.get_seller_payment_methods();
DROP FUNCTION IF EXISTS private.get_seller_payment_methods();

CREATE FUNCTION private.get_seller_payment_methods()
RETURNS TABLE (
  id uuid,
  method_type text,
  provider text,
  account_holder_name text,
  account_last4 text,
  is_active boolean,
  is_primary boolean,
  updated_at timestamptz,
  verification_status text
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
         m.account_last4, m.is_active, m.is_primary, m.updated_at,
         m.verification_status
  FROM public.seller_payment_methods m
  WHERE m.seller_id = v_uid
  ORDER BY CASE m.method_type
    WHEN 'mobile_money' THEN 1 WHEN 'lipa_namba' THEN 2 ELSE 3 END;
END;
$function$;

CREATE FUNCTION public.get_seller_payment_methods()
RETURNS TABLE (
  id uuid, method_type text, provider text, account_holder_name text,
  account_last4 text, is_active boolean, is_primary boolean,
  updated_at timestamptz, verification_status text
)
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT * FROM private.get_seller_payment_methods();
$function$;

REVOKE ALL ON FUNCTION private.get_seller_payment_methods() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_seller_payment_methods() TO authenticated;
REVOKE ALL ON FUNCTION public.get_seller_payment_methods() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_seller_payment_methods() TO authenticated;

-- Re-assert approved Seller authorization at the privileged delete boundary.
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
  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_uid AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'An approved seller account is required.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.seller_payment_methods
  WHERE id = p_method_id AND seller_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout method not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('success', true);
END;
$function$;

-- This is the only verification write path. Authenticated Sellers cannot call it.
CREATE OR REPLACE FUNCTION private.set_seller_payment_method_verification(
  p_method_id uuid,
  p_verification_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Trusted verification process required.' USING ERRCODE = '42501';
  END IF;
  IF p_verification_status NOT IN ('pending', 'verified', 'rejected') THEN
    RAISE EXCEPTION 'Unsupported verification status.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.seller_payment_methods
  SET verification_status = p_verification_status,
      verified_at = CASE WHEN p_verification_status = 'verified' THEN now() ELSE NULL END,
      updated_at = now()
  WHERE id = p_method_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout method not found.' USING ERRCODE = 'P0002';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.set_seller_payment_method_verification(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.set_seller_payment_method_verification(uuid,text) TO service_role;

GRANT USAGE ON SCHEMA private TO service_role;
CREATE OR REPLACE FUNCTION public.set_seller_payment_method_verification(
  p_method_id uuid,
  p_verification_status text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.set_seller_payment_method_verification(p_method_id, p_verification_status);
$function$;

REVOKE ALL ON FUNCTION public.set_seller_payment_method_verification(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_seller_payment_method_verification(uuid,text) TO service_role;
