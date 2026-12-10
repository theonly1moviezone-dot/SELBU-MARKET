-- SELBU MARKET: authoritative customer pricing for catalog and AI.
-- This function reads current offers and the same commission tiers used by checkout.
-- Public output contains customer-facing prices only; checkout remains authoritative.

CREATE OR REPLACE FUNCTION public.get_selbu_product_customer_prices(p_product_ids bigint[])
RETURNS TABLE (
  product_id bigint,
  effective_seller_price numeric,
  customer_price numeric,
  original_customer_price numeric,
  original_seller_price numeric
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
  SELECT
    p.id,
    pricing.effective_price,
    pg_catalog.round(
      pricing.effective_price +
      pg_catalog.round(pricing.effective_price * tier.commission_rate / 100, 2),
      2
    ) AS customer_price,
    CASE WHEN offer.offer_price IS NOT NULL THEN
      pg_catalog.round(
        p.price +
        pg_catalog.round(p.price * original_tier.commission_rate / 100, 2),
        2
      )
    ELSE NULL END AS original_customer_price,
    CASE WHEN offer.offer_price IS NOT NULL THEN p.price ELSE NULL END AS original_seller_price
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
    AND p.is_active = true
    AND p.status = 'active'
    AND p.moderation_status = 'approved'
    AND p.stock > 0
    AND p.archived_at IS NULL
    AND tier.tier_count = 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_selbu_product_customer_prices(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_selbu_product_customer_prices(bigint[]) TO anon, authenticated;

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

REVOKE ALL ON FUNCTION public.search_selbu_marketplace_products(text,text,numeric,numeric,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_selbu_marketplace_products(text,text,numeric,numeric,text,integer,integer) TO anon, authenticated;

COMMENT ON FUNCTION public.search_selbu_marketplace_products(text,text,numeric,numeric,text,integer,integer) IS
  'Public marketplace search with database-authoritative active offers, commission tiers, customer price filters and sorting.';


-- Database-backed AI request throttling. Anonymous traffic shares a conservative
-- bucket; authenticated traffic is isolated by Supabase user ID.
CREATE TABLE IF NOT EXISTS public.selbu_ai_rate_limits (
  bucket_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX IF NOT EXISTS selbu_ai_rate_limits_updated_idx
  ON public.selbu_ai_rate_limits(updated_at);
ALTER TABLE public.selbu_ai_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.selbu_ai_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.selbu_ai_rate_limit_v1(
  p_limit integer DEFAULT 15,
  p_window_seconds integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor text := coalesce(auth.uid()::text, 'anonymous');
  v_key text;
  v_count integer;
  v_started timestamptz;
BEGIN
  IF p_limit < 1 OR p_limit > 100 OR p_window_seconds < 1 OR p_window_seconds > 3600 THEN
    RAISE EXCEPTION 'Invalid AI rate-limit settings' USING ERRCODE = '22023';
  END IF;

  v_key := pg_catalog.md5(v_actor);
  INSERT INTO public.selbu_ai_rate_limits AS current_bucket
    (bucket_key, window_started_at, request_count, updated_at)
  VALUES (v_key, pg_catalog.now(), 1, pg_catalog.now())
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_started_at = CASE
      WHEN current_bucket.window_started_at + pg_catalog.make_interval(secs => p_window_seconds) <= pg_catalog.now()
        THEN pg_catalog.now()
      ELSE current_bucket.window_started_at
    END,
    request_count = CASE
      WHEN current_bucket.window_started_at + pg_catalog.make_interval(secs => p_window_seconds) <= pg_catalog.now()
        THEN 1
      ELSE current_bucket.request_count + 1
    END,
    updated_at = pg_catalog.now()
  RETURNING request_count, window_started_at INTO v_count, v_started;

  RETURN pg_catalog.jsonb_build_object(
    'allowed', v_count <= p_limit,
    'limit', p_limit,
    'remaining', greatest(p_limit - v_count, 0),
    'reset_at', v_started + pg_catalog.make_interval(secs => p_window_seconds)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.selbu_ai_rate_limit_v1(integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.selbu_ai_rate_limit_v1(integer,integer) TO anon, authenticated;

-- Partial indexes keep the public catalog scan bounded to saleable inventory.
CREATE INDEX IF NOT EXISTS products_public_catalog_created_idx
  ON public.products(created_at DESC, id DESC)
  WHERE is_active = true AND status = 'active'
    AND moderation_status = 'approved' AND stock > 0;
CREATE INDEX IF NOT EXISTS products_public_catalog_category_created_idx
  ON public.products(category, created_at DESC, id DESC)
  WHERE is_active = true AND status = 'active'
    AND moderation_status = 'approved' AND stock > 0;
CREATE INDEX IF NOT EXISTS product_price_offers_active_product_idx
  ON public.product_price_offers(product_id, starts_at DESC, ends_at)
  WHERE is_active = true;

CREATE OR REPLACE FUNCTION public.get_selbu_commission_quote_v1(p_seller_price numeric)
RETURNS TABLE (
  commission_rate numeric,
  commission_amount numeric,
  customer_price numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_tier_count integer;
  v_rate numeric;
  v_commission numeric;
BEGIN
  IF p_seller_price IS NULL OR p_seller_price <= 0 THEN
    RAISE EXCEPTION 'Enter a valid seller price' USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::integer, max(t.commission_rate)::numeric
    INTO v_tier_count, v_rate
  FROM public.marketplace_commission_tiers t
  WHERE (t.min_price_exclusive IS NULL OR p_seller_price > t.min_price_exclusive)
    AND (t.max_price_inclusive IS NULL OR p_seller_price <= t.max_price_inclusive);

  IF v_tier_count <> 1 THEN
    RAISE EXCEPTION 'Commission tier is not configured uniquely for this price' USING ERRCODE = '22023';
  END IF;

  v_commission := pg_catalog.round(p_seller_price * v_rate / 100, 2);
  RETURN QUERY SELECT v_rate, v_commission, p_seller_price + v_commission;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_selbu_commission_quote_v1(numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_selbu_commission_quote_v1(numeric) TO authenticated;

