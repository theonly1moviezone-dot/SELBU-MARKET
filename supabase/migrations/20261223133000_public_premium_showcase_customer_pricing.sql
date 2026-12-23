-- The legacy Premium Showcase RPC returns products.price to public callers.
-- Keep its seller-side contract internal and expose a customer-only response.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_selbu_public_premium_showcase_products(
  p_limit integer DEFAULT 12
)
RETURNS TABLE (
  product_id bigint,
  product_name text,
  category text,
  image_url text,
  stock integer,
  seller_name text,
  membership_expires_at timestamptz,
  customer_price numeric,
  original_customer_price numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    showcase.product_id,
    showcase.product_name,
    showcase.category,
    showcase.image_url,
    showcase.stock,
    showcase.seller_name,
    showcase.membership_expires_at,
    pricing.customer_price,
    pricing.original_customer_price
  FROM public.get_premium_showcase_products(p_limit) AS showcase
  LEFT JOIN LATERAL public.get_selbu_public_product_customer_prices(
    ARRAY[showcase.product_id]::bigint[]
  ) AS pricing ON true;
$function$;

REVOKE ALL ON FUNCTION public.get_premium_showcase_products(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_premium_showcase_products(integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.get_selbu_public_premium_showcase_products(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_selbu_public_premium_showcase_products(integer)
  TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.get_premium_showcase_products(integer) IS
  'Internal Premium Showcase source retaining seller-side price; service_role only.';
COMMENT ON FUNCTION public.get_selbu_public_premium_showcase_products(integer) IS
  'Public Premium Showcase response with customer-facing prices only.';

COMMIT;
