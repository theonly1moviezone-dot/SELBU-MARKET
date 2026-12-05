-- Customer-safe pricing RPCs.
-- These public functions deliberately omit seller base prices and offer-table internals.
-- Keep legacy RPCs temporarily until every consumer has migrated and verified.

CREATE OR REPLACE FUNCTION public.get_selbu_product_customer_prices_v2(p_product_ids bigint[])
RETURNS TABLE (
  product_id bigint,
  customer_price numeric,
  original_customer_price numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_product_ids IS NULL OR pg_catalog.cardinality(p_product_ids) = 0
     OR pg_catalog.cardinality(p_product_ids) > 30 THEN
    RAISE EXCEPTION 'Provide between 1 and 30 product IDs' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT p.id,
    pg_catalog.round(pricing.effective_price + pg_catalog.round(pricing.effective_price * tier.commission_rate / 100, 2), 2),
    CASE WHEN offer.offer_price IS NOT NULL
      THEN pg_catalog.round(p.price + pg_catalog.round(p.price * original_tier.commission_rate / 100, 2), 2)
      ELSE NULL
    END
  FROM public.products p
  LEFT JOIN LATERAL (
    SELECT o.offer_price
    FROM public.product_price_offers o
    WHERE o.product_id = p.id AND o.seller_id = p.seller_id
      AND o.is_active = true AND o.starts_at <= pg_catalog.now()
      AND (o.ends_at IS NULL OR o.ends_at > pg_catalog.now())
      AND o.original_price = p.price AND o.offer_price > 0 AND o.offer_price < p.price
    ORDER BY o.starts_at DESC, o.created_at DESC
    LIMIT 1
  ) offer ON true
  CROSS JOIN LATERAL (
    SELECT coalesce(offer.offer_price, p.price)::numeric AS effective_price
  ) pricing
  CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
    FROM public.marketplace_commission_tiers t
    WHERE (t.min_price_exclusive IS NULL OR pricing.effective_price > t.min_price_exclusive)
      AND (t.max_price_inclusive IS NULL OR pricing.effective_price <= t.max_price_inclusive)
  ) tier
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
    FROM public.marketplace_commission_tiers t
    WHERE (t.min_price_exclusive IS NULL OR p.price > t.min_price_exclusive)
      AND (t.max_price_inclusive IS NULL OR p.price <= t.max_price_inclusive)
  ) original_tier ON true
  WHERE p.id = ANY(p_product_ids)
    AND p.is_active = true AND p.status = 'active'
    AND p.moderation_status = 'approved' AND p.stock > 0
    AND p.archived_at IS NULL AND tier.tier_count = 1
    AND (offer.offer_price IS NULL OR original_tier.tier_count = 1);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_selbu_product_customer_prices_v2(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_selbu_product_customer_prices_v2(bigint[]) TO anon, authenticated;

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
  category text,
  image_url text,
  stock integer,
  created_at timestamptz,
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
    SELECT p.id, p.name, p.description, p.category, p.image_url, p.stock, p.created_at,
      p.price::numeric AS seller_price_internal,
      coalesce(offer.offer_price, p.price)::numeric AS effective_price,
      offer.offer_price IS NOT NULL AS has_offer
    FROM public.products p
    LEFT JOIN LATERAL (
      SELECT o.offer_price
      FROM public.product_price_offers o
      WHERE o.product_id = p.id AND o.seller_id = p.seller_id
        AND o.is_active = true AND o.starts_at <= pg_catalog.now()
        AND (o.ends_at IS NULL OR o.ends_at > pg_catalog.now())
        AND o.original_price = p.price AND o.offer_price > 0 AND o.offer_price < p.price
      ORDER BY o.starts_at DESC, o.created_at DESC
      LIMIT 1
    ) offer ON true
    WHERE p.is_active = true AND p.status = 'active'
      AND p.moderation_status = 'approved' AND p.stock > 0
      AND p.archived_at IS NULL
  ),
  priced AS (
    SELECT vp.id, vp.name, vp.description, vp.category, vp.image_url, vp.stock, vp.created_at,
      pg_catalog.round(vp.effective_price + pg_catalog.round(vp.effective_price * current_tier.commission_rate / 100, 2), 2) AS customer_price,
      CASE WHEN vp.has_offer THEN
        pg_catalog.round(vp.seller_price_internal + pg_catalog.round(vp.seller_price_internal * original_tier.commission_rate / 100, 2), 2)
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
      WHERE (t.min_price_exclusive IS NULL OR vp.seller_price_internal > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR vp.seller_price_internal <= t.max_price_inclusive)
    ) original_tier ON true
    WHERE current_tier.tier_count = 1
      AND (NOT vp.has_offer OR original_tier.tier_count = 1)
  ),
  filtered AS (
    SELECT * FROM priced pp
    WHERE (nullif(pg_catalog.btrim(coalesce(p_category, '')), '') IS NULL OR pp.category = pg_catalog.btrim(p_category))
      AND (nullif(pg_catalog.btrim(coalesce(p_search, '')), '') IS NULL
        OR pp.name ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.description, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%'
        OR coalesce(pp.category, '') ILIKE '%' || pg_catalog.btrim(p_search) || '%')
      AND (p_min_customer_price IS NULL OR pp.customer_price >= p_min_customer_price)
      AND (p_max_customer_price IS NULL OR pp.customer_price <= p_max_customer_price)
  )
  SELECT f.id, f.name, f.description, f.category, f.image_url, f.stock, f.created_at,
    f.customer_price, f.original_customer_price, count(*) OVER () AS total_count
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

CREATE OR REPLACE FUNCTION public.get_selbu_active_product_offers_v1()
RETURNS TABLE (
  id bigint,
  name text,
  description text,
  category text,
  image_url text,
  stock integer,
  customer_price numeric,
  original_customer_price numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  RETURN QUERY
  WITH active_offers AS (
    SELECT p.id, p.name, p.description, p.category, p.image_url, p.stock,
      p.price::numeric AS original_seller_price, o.offer_price::numeric AS offer_seller_price,
      pg_catalog.row_number() OVER (PARTITION BY p.id ORDER BY o.starts_at DESC, o.created_at DESC) AS offer_rank
    FROM public.products p
    JOIN public.product_price_offers o
      ON o.product_id = p.id AND o.seller_id = p.seller_id
    WHERE p.is_active = true AND p.status = 'active'
      AND p.moderation_status = 'approved' AND p.stock > 0
      AND p.archived_at IS NULL AND o.is_active = true
      AND o.starts_at <= pg_catalog.now()
      AND (o.ends_at IS NULL OR o.ends_at > pg_catalog.now())
      AND o.original_price = p.price AND o.offer_price > 0 AND o.offer_price < p.price
  ),
  ranked AS (
    SELECT * FROM active_offers WHERE offer_rank = 1
  ),
  calculated AS (
    SELECT r.*,
      current_tier.commission_rate AS current_rate,
      original_tier.commission_rate AS original_rate,
      current_tier.tier_count AS current_tier_count,
      original_tier.tier_count AS original_tier_count
    FROM ranked r
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR r.offer_seller_price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR r.offer_seller_price <= t.max_price_inclusive)
    ) current_tier
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS tier_count, max(t.commission_rate)::numeric AS commission_rate
      FROM public.marketplace_commission_tiers t
      WHERE (t.min_price_exclusive IS NULL OR r.original_seller_price > t.min_price_exclusive)
        AND (t.max_price_inclusive IS NULL OR r.original_seller_price <= t.max_price_inclusive)
    ) original_tier
  )
  SELECT c.id, c.name, c.description, c.category, c.image_url, c.stock,
    pg_catalog.round(c.offer_seller_price + pg_catalog.round(c.offer_seller_price * c.current_rate / 100, 2), 2),
    pg_catalog.round(c.original_seller_price + pg_catalog.round(c.original_seller_price * c.original_rate / 100, 2), 2)
  FROM calculated c
  WHERE c.current_tier_count = 1 AND c.original_tier_count = 1
  ORDER BY c.id DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_selbu_active_product_offers_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_selbu_active_product_offers_v1() TO anon, authenticated;

COMMENT ON FUNCTION public.get_selbu_product_customer_prices_v2(bigint[]) IS
  'Customer-safe product pricing. Returns customer prices only; never seller base prices.';
COMMENT ON FUNCTION public.search_selbu_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer) IS
  'Customer-safe public marketplace search. Seller base prices and offer internals are not returned.';
COMMENT ON FUNCTION public.get_selbu_active_product_offers_v1() IS
  'Customer-safe active offers list. Returns customer-facing prices only.';


-- Retire legacy public pricing RPCs after all known public consumers move to v2.
-- Seller/admin workflows remain separate and are not affected by these revocations.
REVOKE ALL ON FUNCTION public.get_selbu_product_customer_prices(bigint[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.search_selbu_marketplace_products(text,text,numeric,numeric,text,integer,integer) FROM PUBLIC, anon, authenticated;
