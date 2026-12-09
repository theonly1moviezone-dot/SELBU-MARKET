-- The moderation guard previously restored OLD archive flags for every
-- inventory-only update. That prevented sellers from archiving their own
-- products. Permit one narrowly-scoped transaction-local archive operation.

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

  -- This flag is set only by the protected archive RPCs. It permits changes
  -- to is_active/archived_at/archived_by and nothing else.
  IF TG_OP = 'UPDATE'
     AND pg_catalog.current_setting('selbu.seller_archive',true) = 'true' THEN
    IF NEW.seller_id IS DISTINCT FROM OLD.seller_id
       OR NEW.name IS DISTINCT FROM OLD.name
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.price IS DISTINCT FROM OLD.price
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.image_url IS DISTINCT FROM OLD.image_url
       OR NEW.quantity_unit IS DISTINCT FROM OLD.quantity_unit
       OR NEW.stock IS DISTINCT FROM OLD.stock
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.moderation_status IS DISTINCT FROM OLD.moderation_status
       OR NEW.moderation_reason IS DISTINCT FROM OLD.moderation_reason
       OR NEW.moderation_checked_at IS DISTINCT FROM OLD.moderation_checked_at
       OR NEW.moderation_provider IS DISTINCT FROM OLD.moderation_provider
       OR NEW.truthfulness_confirmed IS DISTINCT FROM OLD.truthfulness_confirmed
       OR NEW.truthfulness_policy_version IS DISTINCT FROM OLD.truthfulness_policy_version
       OR NEW.truthfulness_accepted_at IS DISTINCT FROM OLD.truthfulness_accepted_at
       OR NEW.truthfulness_accepted_by IS DISTINCT FROM OLD.truthfulness_accepted_by
       OR NEW.is_active IS DISTINCT FROM false
       OR NEW.archived_at IS NULL
       OR NEW.archived_by IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'Seller archive operation may only disable and archive the seller-owned listing.';
    END IF;
    RETURN NEW;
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
      OR NEW.image_url IS DISTINCT FROM OLD.image_url
      OR NEW.quantity_unit IS DISTINCT FROM OLD.quantity_unit;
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

-- Existing seller archive action uses the same transaction-local, archive-only
-- capability. It still checks ownership and active seller role through triggers.
CREATE OR REPLACE FUNCTION public.seller_archive_product(p_product_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_seller_id uuid;
  v_archived_at timestamptz;
  v_stock integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT p.seller_id, p.archived_at, p.stock
  INTO v_seller_id, v_archived_at, v_stock
  FROM public.products p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND OR v_seller_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Product not found or access denied';
  END IF;

  IF v_archived_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', true, 'already_archived', true, 'product_id', p_product_id
    );
  END IF;

  PERFORM pg_catalog.set_config('selbu.seller_archive','true',true);

  UPDATE public.products
  SET archived_at = pg_catalog.now(),
      archived_by = auth.uid(),
      is_active = false
  WHERE id = p_product_id
    AND seller_id = auth.uid()
    AND archived_at IS NULL;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'already_archived', false,
    'product_id', p_product_id,
    'stock_at_archive', v_stock
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_archive_product(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_archive_product(bigint) TO authenticated;
