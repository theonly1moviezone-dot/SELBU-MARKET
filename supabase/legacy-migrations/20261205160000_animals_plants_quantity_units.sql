-- SELBU MARKET: Animals & Plants listings with clear quantity units.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS quantity_unit text NOT NULL DEFAULT 'piece';

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_quantity_unit_check;
ALTER TABLE public.products
  ADD CONSTRAINT products_quantity_unit_check
  CHECK (quantity_unit IN ('piece','pair','dozen','kg','gram','litre','bag','crate','bunch','seedling','tree','ton'));

COMMENT ON COLUMN public.products.quantity_unit IS
  'Unit used to describe available stock for physical goods, including animals, plants and agricultural produce.';

-- Quantity unit is part of the listing content and must return an approved listing to moderation.
-- Keep the declaration audit snapshot in sync with the new Animals & Plants field.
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
      OR NEW.image_url IS DISTINCT FROM OLD.image_url
      OR NEW.quantity_unit IS DISTINCT FROM OLD.quantity_unit;
  END IF;
  IF v_content_changed THEN
    INSERT INTO public.seller_product_truthfulness_declarations
      (product_id, seller_id, policy_version, accepted_at, product_snapshot)
    VALUES (
      NEW.id, NEW.seller_id, NEW.truthfulness_policy_version,
      coalesce(NEW.truthfulness_accepted_at, pg_catalog.now()),
      pg_catalog.jsonb_build_object(
        'name', NEW.name, 'description', NEW.description, 'price', NEW.price,
        'category', NEW.category, 'stock', NEW.stock, 'quantity_unit', NEW.quantity_unit,
        'image_url', NEW.image_url
      )
    );
  END IF;
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.search_selbu_marketplace_products_v2(
  p_category text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_min_customer_price numeric DEFAULT NULL,
  p_max_customer_price numeric DEFAULT NULL,
  p_sort text DEFAULT 'newest',
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 24
)
RETURNS TABLE (
  id bigint,
  name text,
  description text,
  price numeric,
  category text,
  image_url text,
  stock integer,
  quantity_unit text,
  created_at timestamptz,
  offer_price numeric,
  original_price numeric,
  customer_price numeric,
  original_customer_price numeric,
  total_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_sort NOT IN ('newest', 'price_asc', 'price_desc')
     OR p_offset < 0 OR p_offset > 1000000
     OR p_limit < 1 OR p_limit > 100
     OR (p_min_customer_price IS NOT NULL AND p_min_customer_price < 0)
     OR (p_max_customer_price IS NOT NULL AND p_max_customer_price < 0)
     OR (p_min_customer_price IS NOT NULL AND p_max_customer_price IS NOT NULL
         AND p_min_customer_price > p_max_customer_price)
     OR pg_catalog.length(coalesce(p_search, '')) > 80 THEN
    RAISE EXCEPTION 'Invalid marketplace search filters' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH visible_products AS (
    SELECT
      p.id, p.name, p.description, p.price::numeric AS price,
      p.category, p.image_url, p.stock, p.quantity_unit, p.created_at,
      CASE WHEN offer.offer_price IS NOT NULL THEN offer.offer_price ELSE p.price END::numeric AS effective_price,
      CASE WHEN offer.offer_price IS NOT NULL THEN offer.offer_price ELSE NULL END::numeric AS offer_price,
      CASE WHEN offer.offer_price IS NOT NULL THEN p.price ELSE NULL END::numeric AS original_price
    FROM public.products p
    LEFT JOIN LATERAL (
      SELECT o.offer_price
      FROM public.product_price_offers o
      WHERE o.product_id = p.id
        AND o.seller_id = p.seller_id
        AND o.is_active = true
        AND o.starts_at <= pg_catalog.now()
        AND (o.ends_at IS NULL OR o.ends_at > pg_catalog.now())
        AND o.original_price = p.price
        AND o.offer_price > 0
        AND o.offer_price < p.price
      ORDER BY o.starts_at DESC, o.created_at DESC
      LIMIT 1
    ) offer ON true
    WHERE p.is_active = true
      AND p.status = 'active'
      AND p.moderation_status = 'approved'
      AND p.stock > 0
      AND p.archived_at IS NULL
  ),
  priced_products AS (
    SELECT
      vp.*,
      pg_catalog.round(vp.effective_price + pg_catalog.round(vp.effective_price * current_tier.commission_rate / 100, 2), 2) AS customer_price,
      CASE WHEN vp.offer_price IS NOT NULL
        THEN pg_catalog.round(vp.price + pg_catalog.round(vp.price * original_tier.commission_rate / 100, 2), 2)
        ELSE NULL
      END AS original_customer_price
    FROM visible_products vp
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR vp.effective_price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR vp.effective_price <= t.max_price_inclusive)
    ) current_tier
    LEFT JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR vp.price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR vp.price <= t.max_price_inclusive)
    ) original_tier ON true
    WHERE current_tier.tier_count = 1
      AND (vp.offer_price IS NULL OR original_tier.tier_count = 1)
  ),
  filtered AS (
    SELECT * FROM priced_products pp
    WHERE (nullif(pg_catalog.btrim(coalesce(p_category, '')), '') IS NULL OR pp.category = pg_catalog.btrim(p_category))
      AND (nullif(pg_catalog.btrim(coalesce(p_search, '')), '') IS NULL
        OR pp.name ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.description, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.category, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%')
      AND (p_min_customer_price IS NULL OR pp.customer_price >= p_min_customer_price)
      AND (p_max_customer_price IS NULL OR pp.customer_price <= p_max_customer_price)
  )
  SELECT
    f.id, f.name, f.description, f.price, f.category, f.image_url, f.stock, f.quantity_unit, f.created_at,
    f.offer_price, f.original_price, f.customer_price, f.original_customer_price,
    count(*) OVER () AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort = 'price_asc' THEN f.customer_price END ASC NULLS LAST,
    CASE WHEN p_sort = 'price_desc' THEN f.customer_price END DESC NULLS LAST,
    f.created_at DESC, f.id DESC
  LIMIT p_limit OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION public.search_selbu_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_selbu_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer) TO anon, authenticated;
