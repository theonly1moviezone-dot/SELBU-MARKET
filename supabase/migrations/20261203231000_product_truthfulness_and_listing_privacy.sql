-- SELBU MARKET: server-enforced seller truthfulness declaration and listing contact guard.
-- This migration intentionally does not introduce third-party AI/OCR services.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS truthfulness_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS truthfulness_policy_version text,
  ADD COLUMN IF NOT EXISTS truthfulness_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS truthfulness_accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.seller_product_truthfulness_declarations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  policy_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  product_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seller_product_declarations_seller_created_idx
  ON public.seller_product_truthfulness_declarations (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS seller_product_declarations_product_created_idx
  ON public.seller_product_truthfulness_declarations (product_id, created_at DESC);

ALTER TABLE public.seller_product_truthfulness_declarations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Sellers read own product declarations"
  ON public.seller_product_truthfulness_declarations;
CREATE POLICY "Sellers read own product declarations"
  ON public.seller_product_truthfulness_declarations
  FOR SELECT TO authenticated
  USING (seller_id = (SELECT auth.uid()));

REVOKE ALL ON public.seller_product_truthfulness_declarations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.seller_product_truthfulness_declarations TO authenticated;

CREATE OR REPLACE FUNCTION public.selbu_listing_text_has_contact(p_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    COALESCE(p_text, '') ~* '[A-Z0-9._%+-]+[[:space:]]*(@|\[at\]|\(at\))[[:space:]]*[A-Z0-9.-]+[[:space:]]*(\.|\[dot\]|\(dot\))[[:space:]]*[A-Z]{2,}'
    OR COALESCE(p_text, '') ~* '(https?://|www\.|wa\.me/|t\.me/|instagram\.com|facebook\.com|tiktok\.com|snapchat\.com|x\.com/)'
    OR COALESCE(p_text, '') ~* '(^|[^0-9])((\+?255|00255)[[:space:].()/-]*[67][0-9][0-9]([[:space:].()/-]*[0-9]){6}|0[67][0-9][0-9]([[:space:].()/-]*[0-9]){6})([^0-9]|$)'
    OR COALESCE(p_text, '') ~* '(@[A-Z0-9_.]{3,})'
    OR COALESCE(p_text, '') ~* '(whats?app|wasap|telegram|dm me|inbox me|call me|text me|contact me|nipigie|wasiliana na mimi|namba yangu)'
    OR COALESCE(p_text, '') ~* '(lipa moja kwa moja|tuma (pesa|hela) (kwenye|kwa)|mpesa (number|namba)|tigopesa (number|namba)|airtel money (number|namba)|halo pesa (number|namba))';
$function$;

CREATE OR REPLACE FUNCTION public.selbu_guard_product_listing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_content_changed boolean := false;
  v_combined_text text;
BEGIN
  -- Trusted server-side moderation may update listings without a seller
  -- attestation. Ordinary authenticated clients cannot use this bypass.
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_content_changed := true;
  ELSE
    v_content_changed :=
      NEW.name IS DISTINCT FROM OLD.name
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.image_url IS DISTINCT FROM OLD.image_url;
  END IF;

  IF NOT v_content_changed THEN
    -- Do not let a client forge or rewrite the historical declaration fields.
    IF TG_OP = 'UPDATE' THEN
      NEW.truthfulness_confirmed := OLD.truthfulness_confirmed;
      NEW.truthfulness_policy_version := OLD.truthfulness_policy_version;
      NEW.truthfulness_accepted_at := OLD.truthfulness_accepted_at;
      NEW.truthfulness_accepted_by := OLD.truthfulness_accepted_by;
    END IF;
    RETURN NEW;
  END IF;

  IF v_user_id IS NULL OR NEW.seller_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Product listings must be submitted by the authenticated seller account.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_applications sa
    WHERE sa.user_id = v_user_id
      AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'A seller application approved by SELBU MARKET is required before listing products.';
  END IF;

  IF NEW.truthfulness_confirmed IS DISTINCT FROM true
     OR NEW.truthfulness_policy_version IS DISTINCT FROM '2026-12-03-v1' THEN
    RAISE EXCEPTION 'Accept the current SELBU MARKET product truthfulness declaration before submitting this listing.';
  END IF;

  IF NULLIF(trim(NEW.name), '') IS NULL
     OR char_length(trim(NEW.name)) < 3
     OR char_length(trim(NEW.name)) > 100
     OR NULLIF(trim(NEW.description), '') IS NULL
     OR char_length(trim(NEW.description)) < 20
     OR char_length(NEW.description) > 2000
     OR NULLIF(trim(NEW.category), '') IS NULL
     OR NEW.price IS NULL OR NEW.price <= 0
     OR NEW.stock IS NULL OR NEW.stock < 0
     OR NULLIF(trim(NEW.image_url), '') IS NULL THEN
    RAISE EXCEPTION 'Complete all required product fields with valid values before submission.';
  END IF;

  v_combined_text := concat_ws(' ', NEW.name, NEW.description);
  IF public.selbu_listing_text_has_contact(v_combined_text) THEN
    RAISE EXCEPTION 'Contact details, external contact links and off-platform payment instructions are not allowed in product listings.';
  END IF;

  NEW.truthfulness_confirmed := true;
  NEW.truthfulness_policy_version := '2026-12-03-v1';
  NEW.truthfulness_accepted_at := now();
  NEW.truthfulness_accepted_by := v_user_id;
  NEW.is_active := false;
  NEW.status := 'pending';
  NEW.moderation_status := 'pending';

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_guard_product_listing ON public.products;
CREATE TRIGGER selbu_guard_product_listing
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.selbu_guard_product_listing();

CREATE OR REPLACE FUNCTION public.selbu_record_product_truthfulness_declaration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_content_changed boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_content_changed := true;
  ELSE
    v_content_changed :=
      NEW.name IS DISTINCT FROM OLD.name
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.image_url IS DISTINCT FROM OLD.image_url;
  END IF;

  IF v_content_changed AND NEW.truthfulness_confirmed = true THEN
    INSERT INTO public.seller_product_truthfulness_declarations (
      product_id, seller_id, policy_version, accepted_at, product_snapshot
    )
    VALUES (
      NEW.id,
      NEW.seller_id,
      NEW.truthfulness_policy_version,
      COALESCE(NEW.truthfulness_accepted_at, now()),
      jsonb_build_object(
        'name', NEW.name,
        'description', NEW.description,
        'price', NEW.price,
        'category', NEW.category,
        'stock', NEW.stock,
        'image_url', NEW.image_url
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_record_product_truthfulness_declaration ON public.products;
CREATE TRIGGER selbu_record_product_truthfulness_declaration
AFTER INSERT OR UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.selbu_record_product_truthfulness_declaration();

-- Restrictive policy ensures existing permissive SELECT policies cannot make
-- pending/rejected listings publicly readable. Sellers still see their own
-- listings; allow-listed marketplace admins can review all listings.
CREATE OR REPLACE FUNCTION public.selbu_is_marketplace_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.marketplace_admins ma
    WHERE ma.user_id = auth.uid()
  );
$function$;

DROP POLICY IF EXISTS "Marketplace admins read product declarations"
  ON public.seller_product_truthfulness_declarations;
CREATE POLICY "Marketplace admins read product declarations"
  ON public.seller_product_truthfulness_declarations
  FOR SELECT TO authenticated
  USING (public.selbu_is_marketplace_admin());

REVOKE ALL ON FUNCTION public.selbu_is_marketplace_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.selbu_is_marketplace_admin() TO anon, authenticated;

DROP POLICY IF EXISTS "Marketplace admins read all products" ON public.products;
CREATE POLICY "Marketplace admins read all products"
  ON public.products
  FOR SELECT TO authenticated
  USING (public.selbu_is_marketplace_admin());

DROP POLICY IF EXISTS "SELBU restrict product visibility to approved listings"
  ON public.products;
CREATE POLICY "SELBU restrict product visibility to approved listings"
  ON public.products
  AS RESTRICTIVE
  FOR SELECT
  TO anon, authenticated
  USING (
    (seller_id = (SELECT auth.uid()))
    OR (
      is_active = true
      AND status = 'active'
      AND moderation_status = 'approved'
      AND stock > 0
    )
    OR public.selbu_is_marketplace_admin()
  );
