-- SELBU MARKET: product moderation integrity and admin review workflow.
-- Additive follow-up migration. Apply only after reviewing the live schema.
-- Sellers may edit their own listings; every content edit returns the listing to review.
-- Browser roles cannot directly alter moderation metadata or delete/truncate products.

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
REVOKE ALL ON public.seller_product_truthfulness_declarations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.seller_product_truthfulness_declarations TO authenticated;
DROP POLICY IF EXISTS "Sellers read own product declarations" ON public.seller_product_truthfulness_declarations;
CREATE POLICY "Sellers read own product declarations"
  ON public.seller_product_truthfulness_declarations
  FOR SELECT TO authenticated USING (seller_id = (SELECT auth.uid()));
CREATE OR REPLACE FUNCTION public.selbu_is_marketplace_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma
    WHERE ma.user_id = auth.uid()
  );
$function$;
DROP POLICY IF EXISTS "Marketplace admins read product declarations" ON public.seller_product_truthfulness_declarations;
CREATE POLICY "Marketplace admins read product declarations"
  ON public.seller_product_truthfulness_declarations
  FOR SELECT TO authenticated USING (public.selbu_is_marketplace_admin());

CREATE OR REPLACE FUNCTION public.selbu_listing_text_has_contact(p_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $function$
  SELECT
    coalesce(p_text, '') ~* '[A-Z0-9._%+-]+[[:space:]]*(@|\[at\]|\(at\))[[:space:]]*[A-Z0-9.-]+[[:space:]]*(\.|\[dot\]|\(dot\))[[:space:]]*[A-Z]{2,}'
    OR coalesce(p_text, '') ~* '(https?://|www\.|wa\.me/|t\.me/|instagram\.com|facebook\.com|tiktok\.com|snapchat\.com|x\.com/)'
    OR coalesce(p_text, '') ~* '(^|[^0-9])((\+?255|00255)[[:space:].()/-]*[67][0-9][0-9]([[:space:].()/-]*[0-9]){6}|0[67][0-9][0-9]([[:space:].()/-]*[0-9]){6})([^0-9]|$)'
    OR coalesce(p_text, '') ~* '(@[A-Z0-9_.]{3,})'
    OR coalesce(p_text, '') ~* '(whats?app|wasap|telegram|dm me|inbox me|call me|text me|contact me|nipigie|wasiliana na mimi|namba yangu)'
    OR coalesce(p_text, '') ~* '(lipa moja kwa moja|tuma (pesa|hela) (kwenye|kwa)|mpesa (number|namba)|tigopesa (number|namba)|airtel money (number|namba)|halo pesa (number|namba))';
$function$;

REVOKE ALL ON FUNCTION public.selbu_is_marketplace_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.selbu_is_marketplace_admin() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.selbu_guard_product_listing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_content_changed boolean := false;
BEGIN
  -- Only the trusted payment/backend service or allow-listed marketplace admins
  -- may perform moderation-state transitions.
  IF auth.role() = 'service_role' OR public.selbu_is_marketplace_admin() THEN
    RETURN NEW;
  END IF;

  IF v_actor IS NULL OR NEW.seller_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Bidhaa lazima isimamiwe na akaunti ya muuzaji aliyeingia.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_actor AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Muuzaji lazima awe ameidhinishwa na SELBU MARKET.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_content_changed := true;
  ELSE
    IF NEW.seller_id IS DISTINCT FROM OLD.seller_id THEN
      RAISE EXCEPTION 'Umiliki wa bidhaa hauwezi kubadilishwa na muuzaji.';
    END IF;
    v_content_changed :=
      NEW.name IS DISTINCT FROM OLD.name
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.image_url IS DISTINCT FROM OLD.image_url;
  END IF;

  IF v_content_changed THEN
    IF NEW.truthfulness_confirmed IS DISTINCT FROM true
       OR NEW.truthfulness_policy_version IS DISTINCT FROM '2026-12-03-v1' THEN
      RAISE EXCEPTION 'Thibitisha ukweli wa taarifa za bidhaa kwa sera ya sasa kabla ya kutuma.';
    END IF;

    IF nullif(pg_catalog.btrim(coalesce(NEW.name, '')), '') IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(NEW.name)) NOT BETWEEN 3 AND 100
       OR nullif(pg_catalog.btrim(coalesce(NEW.description, '')), '') IS NULL
       OR pg_catalog.char_length(NEW.description) NOT BETWEEN 20 AND 2000
       OR nullif(pg_catalog.btrim(coalesce(NEW.category, '')), '') IS NULL
       OR NEW.price IS NULL OR NEW.price <= 0
       OR NEW.stock IS NULL OR NEW.stock < 0
       OR nullif(pg_catalog.btrim(coalesce(NEW.image_url, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Taarifa za bidhaa hazijakamilika au si sahihi.';
    END IF;

    IF public.selbu_listing_text_has_contact(concat_ws(' ', NEW.name, NEW.description)) THEN
      RAISE EXCEPTION 'Namba, email, viungo vya mawasiliano na maelekezo ya malipo nje ya SELBU MARKET hayaruhusiwi.';
    END IF;

    NEW.truthfulness_confirmed := true;
    NEW.truthfulness_policy_version := '2026-12-03-v1';
    NEW.truthfulness_accepted_at := pg_catalog.now();
    NEW.truthfulness_accepted_by := v_actor;
    NEW.is_active := false;
    NEW.status := 'pending';
    NEW.moderation_status := 'pending';
    NEW.moderation_reason := NULL;
    NEW.moderation_checked_at := NULL;
    NEW.moderation_provider := NULL;
    NEW.archived_at := NULL;
    NEW.archived_by := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Inventory-only changes do not erase moderation or archive state.
    NEW.truthfulness_confirmed := OLD.truthfulness_confirmed;
    NEW.truthfulness_policy_version := OLD.truthfulness_policy_version;
    NEW.truthfulness_accepted_at := OLD.truthfulness_accepted_at;
    NEW.truthfulness_accepted_by := OLD.truthfulness_accepted_by;
    NEW.is_active := OLD.is_active;
    NEW.status := OLD.status;
    NEW.moderation_status := OLD.moderation_status;
    NEW.moderation_reason := OLD.moderation_reason;
    NEW.moderation_checked_at := OLD.moderation_checked_at;
    NEW.moderation_provider := OLD.moderation_provider;
    NEW.archived_at := OLD.archived_at;
    NEW.archived_by := OLD.archived_by;
  ELSE
    NEW.is_active := false;
    NEW.status := 'pending';
    NEW.moderation_status := 'pending';
    NEW.moderation_reason := NULL;
    NEW.moderation_checked_at := NULL;
    NEW.moderation_provider := NULL;
    NEW.archived_at := NULL;
    NEW.archived_by := NULL;
    NEW.truthfulness_accepted_at := pg_catalog.now();
    NEW.truthfulness_accepted_by := v_actor;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_guard_product_listing ON public.products;
CREATE TRIGGER selbu_guard_product_listing
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.selbu_guard_product_listing();

CREATE OR REPLACE FUNCTION public.selbu_record_product_truthfulness_declaration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_content_changed boolean := TG_OP = 'INSERT';
BEGIN
  IF auth.role() = 'service_role' OR public.selbu_is_marketplace_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    v_content_changed :=
      NEW.name IS DISTINCT FROM OLD.name
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.image_url IS DISTINCT FROM OLD.image_url;
  END IF;
  IF v_content_changed THEN
    INSERT INTO public.seller_product_truthfulness_declarations
      (product_id, seller_id, policy_version, accepted_at, product_snapshot)
    VALUES (
      NEW.id, NEW.seller_id, NEW.truthfulness_policy_version,
      coalesce(NEW.truthfulness_accepted_at, pg_catalog.now()),
      pg_catalog.jsonb_build_object(
        'name', NEW.name, 'description', NEW.description, 'price', NEW.price,
        'category', NEW.category, 'stock', NEW.stock, 'image_url', NEW.image_url
      )
    );
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_record_product_truthfulness_declaration ON public.products;
CREATE TRIGGER selbu_record_product_truthfulness_declaration
AFTER INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.selbu_record_product_truthfulness_declaration();

-- Replace seller INSERT/UPDATE policies so an approved seller can edit an
-- active listing; the BEFORE trigger automatically sends content changes
-- back to pending review and deactivates the public listing.
DO $policy$
DECLARE v_policy record;
BEGIN
  FOR v_policy IN
    SELECT policyname FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename = 'products'
      AND cmd IN ('INSERT', 'UPDATE')
  LOOP
    EXECUTE pg_catalog.format('DROP POLICY %I ON public.products', v_policy.policyname);
  END LOOP;
END;
$policy$;

CREATE POLICY "SELBU sellers insert own pending products"
  ON public.products FOR INSERT TO authenticated
  WITH CHECK (
    seller_id = (SELECT auth.uid())
    AND status = 'pending'
    AND is_active = false
    AND EXISTS (
      SELECT 1 FROM public.seller_applications sa
      WHERE sa.user_id = (SELECT auth.uid()) AND sa.status = 'approved'
    )
  );

CREATE POLICY "SELBU sellers update own products"
  ON public.products FOR UPDATE TO authenticated
  USING (
    seller_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.seller_applications sa
      WHERE sa.user_id = (SELECT auth.uid()) AND sa.status = 'approved'
    )
  )
  WITH CHECK (
    seller_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.seller_applications sa
      WHERE sa.user_id = (SELECT auth.uid()) AND sa.status = 'approved'
    )
  );

DROP POLICY IF EXISTS "Marketplace admins read all products" ON public.products;
CREATE POLICY "Marketplace admins read all products"
  ON public.products FOR SELECT TO authenticated
  USING (public.selbu_is_marketplace_admin());

DROP POLICY IF EXISTS "SELBU restrict product visibility to approved listings" ON public.products;
CREATE POLICY "SELBU restrict product visibility to approved listings"
  ON public.products AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (
    seller_id = (SELECT auth.uid())
    OR (
      is_active = true AND status = 'active'
      AND moderation_status = 'approved' AND stock > 0 AND archived_at IS NULL
    )
    OR public.selbu_is_marketplace_admin()
  );

-- Revoke all browser INSERT/UPDATE column grants before granting the exact
-- fields required by the seller forms. This also removes older column grants.
DO $grants$
DECLARE v_column record;
BEGIN
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
    ON TABLE public.products FROM anon, authenticated;
  FOR v_column IN
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'products'
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%I), UPDATE (%I) ON TABLE public.products FROM anon, authenticated',
      v_column.column_name, v_column.column_name
    );
  END LOOP;
END;
$grants$;

GRANT INSERT (
  seller_id, name, description, price, category, stock, image_url,
  is_active, status, truthfulness_confirmed, truthfulness_policy_version
) ON TABLE public.products TO authenticated;
GRANT UPDATE (
  name, description, price, category, stock, image_url,
  truthfulness_confirmed, truthfulness_policy_version
) ON TABLE public.products TO authenticated;
GRANT SELECT ON TABLE public.products TO anon, authenticated;

-- Append-only product moderation audit.
CREATE TABLE IF NOT EXISTS public.product_moderation_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX IF NOT EXISTS product_moderation_audit_product_created_idx
  ON public.product_moderation_audit_logs(product_id, created_at DESC);
ALTER TABLE public.product_moderation_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_moderation_audit_logs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_product_v1(
  p_product_id bigint,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_product public.products%ROWTYPE;
  v_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = v_actor
  ) THEN
    RAISE EXCEPTION 'Marketplace administrator access required' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decision must be approve or reject' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND (v_reason IS NULL OR pg_catalog.char_length(v_reason) < 5 OR pg_catalog.char_length(v_reason) > 1000) THEN
    RAISE EXCEPTION 'A rejection reason between 5 and 1000 characters is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_product FROM public.products
  WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found' USING ERRCODE = 'P0002'; END IF;
  IF v_product.status <> 'pending' OR v_product.moderation_status <> 'pending' OR v_product.is_active THEN
    RAISE EXCEPTION 'Only inactive pending products can be reviewed' USING ERRCODE = '22023';
  END IF;
  IF v_product.seller_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_product.seller_id AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Product does not belong to an approved seller' USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    IF v_product.stock < 1 OR v_product.price <= 0
       OR NOT v_product.truthfulness_confirmed
       OR v_product.image_url IS NULL THEN
      RAISE EXCEPTION 'Product is missing valid stock, price, image or seller declaration' USING ERRCODE = '22023';
    END IF;
    UPDATE public.products SET
      status = 'active', is_active = true, moderation_status = 'approved',
      moderation_reason = NULL, moderation_checked_at = pg_catalog.now(),
      moderation_provider = 'manual_admin'
    WHERE id = p_product_id;
  ELSE
    UPDATE public.products SET
      status = 'pending', is_active = false, moderation_status = 'rejected',
      moderation_reason = v_reason, moderation_checked_at = pg_catalog.now(),
      moderation_provider = 'manual_admin'
    WHERE id = p_product_id;
  END IF;

  INSERT INTO public.product_moderation_audit_logs(product_id, actor_user_id, decision, reason)
  VALUES (p_product_id, v_actor, CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END, v_reason);

  RETURN pg_catalog.jsonb_build_object(
    'success', true, 'product_id', p_product_id,
    'status', CASE WHEN p_decision = 'approve' THEN 'active' ELSE 'pending' END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_product_v1(bigint,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_product_v1(bigint,text,text) TO authenticated;

COMMENT ON FUNCTION public.admin_review_product_v1(bigint,text,text) IS
  'Marketplace-admin-only product moderation. Approval/rejection is recorded in an append-only audit table.';
