-- Keep public marketplace search useful without disclosing seller-side prices.
-- Existing RPCs retain their internal contract for service-role consumers only.
-- Public wrappers expose customer-facing prices and listing metadata only.

BEGIN;

CREATE OR REPLACE FUNCTION public.search_selbu_public_marketplace_products_v1(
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
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    result.id, result.name, result.description, result.category,
    result.image_url, result.stock, result.created_at,
    result.customer_price, result.original_customer_price, result.total_count
  FROM public.search_selbu_marketplace_products(
    p_category, p_search, p_min_customer_price, p_max_customer_price,
    p_sort, p_offset, p_limit
  ) AS result;
$function$;

CREATE OR REPLACE FUNCTION public.search_selbu_public_marketplace_products_v2(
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
  quantity_unit text,
  created_at timestamptz,
  customer_price numeric,
  original_customer_price numeric,
  total_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    result.id, result.name, result.description, result.category,
    result.image_url, result.stock, result.quantity_unit, result.created_at,
    result.customer_price, result.original_customer_price, result.total_count
  FROM public.search_selbu_marketplace_products_v2(
    p_category, p_search, p_min_customer_price, p_max_customer_price,
    p_sort, p_offset, p_limit
  ) AS result;
$function$;

-- The underlying RPCs include seller-side price and offer fields. They are no
-- longer exposed to browser roles; public callers use the narrow wrappers.
REVOKE ALL ON FUNCTION public.search_selbu_marketplace_products(text,text,numeric,numeric,text,integer,integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.search_selbu_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_selbu_marketplace_products(text,text,numeric,numeric,text,integer,integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.search_selbu_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.search_selbu_public_marketplace_products_v1(text,text,numeric,numeric,text,integer,integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.search_selbu_public_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_selbu_public_marketplace_products_v1(text,text,numeric,numeric,text,integer,integer)
  TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_selbu_public_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer)
  TO anon, authenticated, service_role;

-- Guest traffic is rate-limited per request-origin IP in the API route rather
-- than a single shared "anonymous" database bucket. Signed-in users retain
-- their account-scoped database quota.
REVOKE ALL ON FUNCTION public.selbu_ai_rate_limit_v1(integer,integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.selbu_ai_rate_limit_v1(integer,integer)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.search_selbu_public_marketplace_products_v1(text,text,numeric,numeric,text,integer,integer) IS
  'Public product search. Exposes customer-facing prices only; seller price and offer fields remain private.';
COMMENT ON FUNCTION public.search_selbu_public_marketplace_products_v2(text,text,numeric,numeric,text,integer,integer) IS
  'Public product search with quantity unit. Exposes customer-facing prices only; seller price and offer fields remain private.';
COMMENT ON FUNCTION public.selbu_ai_rate_limit_v1(integer,integer) IS
  'Account-scoped AI rate limit. Anonymous access is denied; guest requests are rate-limited at the API boundary.';

COMMIT;
