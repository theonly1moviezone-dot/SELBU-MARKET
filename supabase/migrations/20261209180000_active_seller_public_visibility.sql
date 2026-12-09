-- Public listings and every SECURITY DEFINER catalogue RPC must respect
-- the authoritative active Seller role, not just a historical approved application.
CREATE OR REPLACE FUNCTION public.selbu_is_active_seller(p_seller_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_seller_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = p_seller_id AND r.role = 'seller' AND r.is_active = true
  );
$function$;

REVOKE ALL ON FUNCTION public.selbu_is_active_seller(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.selbu_is_active_seller(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS "SELBU public products require active seller role" ON public.products;
CREATE POLICY "SELBU public products require active seller role"
  ON public.products AS RESTRICTIVE
  FOR SELECT TO anon, authenticated
  USING (
    seller_id = (SELECT auth.uid())
    OR public.selbu_is_active_seller(seller_id)
    OR public.selbu_is_marketplace_admin()
  );

DROP POLICY IF EXISTS "SELBU public product offers require active seller role" ON public.product_price_offers;
CREATE POLICY "SELBU public product offers require active seller role"
  ON public.product_price_offers AS RESTRICTIVE
  FOR SELECT TO anon, authenticated
  USING (
    seller_id = (SELECT auth.uid())
    OR public.selbu_is_active_seller(seller_id)
    OR public.selbu_is_marketplace_admin()
  );

DROP POLICY IF EXISTS "SELBU public services require active seller role" ON public.marketplace_services;
CREATE POLICY "SELBU public services require active seller role"
  ON public.marketplace_services AS RESTRICTIVE
  FOR SELECT TO anon, authenticated
  USING (
    provider_id = (SELECT auth.uid())
    OR public.selbu_is_active_seller(provider_id)
    OR public.selbu_is_marketplace_admin()
  );

CREATE OR REPLACE FUNCTION public.search_selbu_marketplace_products(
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
      p.category, p.image_url, p.stock, p.created_at,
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
      AND public.selbu_is_active_seller(p.seller_id)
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
    f.id, f.name, f.description, f.price, f.category, f.image_url, f.stock, f.created_at,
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

CREATE OR REPLACE FUNCTION public.search_selbu_marketplace_products_v2(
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
      AND public.selbu_is_active_seller(p.seller_id)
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

CREATE OR REPLACE FUNCTION public.get_premium_showcase_products(p_limit integer DEFAULT 12)
RETURNS TABLE (
  product_id bigint,
  product_name text,
  price numeric,
  category text,
  image_url text,
  stock integer,
  seller_name text,
  membership_expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH eligible AS (
    SELECT
      p.id,
      p.name,
      p.price,
      p.category,
      p.image_url,
      p.stock,
      p.seller_id,
      sa.business_name,
      ps.expires_at,
      row_number() OVER (
        PARTITION BY p.seller_id
        ORDER BY md5(p.id::text || current_date::text)
      ) AS seller_product_position,
      dense_rank() OVER (
        ORDER BY md5(p.seller_id::text || current_date::text)
      ) AS seller_rotation_position
    FROM public.products p
    JOIN public.seller_applications sa
      ON sa.user_id = p.seller_id AND sa.status = 'approved'
    JOIN public.premium_subscriptions ps
      ON ps.seller_id = p.seller_id
     AND ps.status = 'active'
     AND ps.expires_at > now()
    WHERE p.is_active = true
      AND p.status = 'active'
      AND p.moderation_status = 'approved'
      AND p.stock > 0
      AND p.archived_at IS NULL
      AND public.selbu_is_active_seller(p.seller_id)
  )
  SELECT
    e.id, e.name, e.price, e.category, e.image_url, e.stock,
    e.business_name, e.expires_at
  FROM eligible e
  WHERE e.seller_product_position = 1
  ORDER BY e.seller_rotation_position
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 24);
$function$;
