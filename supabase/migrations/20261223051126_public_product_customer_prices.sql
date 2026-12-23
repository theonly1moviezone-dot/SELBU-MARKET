-- Expose only customer-facing prices through the public marketplace RPC.
-- The legacy pricing helper returns seller-side price fields and must remain
-- service-role-only. Public catalog and AI callers use the narrow wrapper.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_selbu_public_product_customer_prices(
  p_product_ids bigint[]
)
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
  IF p_product_ids IS NULL
     OR pg_catalog.cardinality(p_product_ids) = 0
     OR pg_catalog.cardinality(p_product_ids) > 30 THEN
    RAISE EXCEPTION 'Provide between 1 and 30 product IDs'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    prices.product_id,
    prices.customer_price,
    prices.original_customer_price
  FROM public.get_selbu_product_customer_prices(p_product_ids) AS prices;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_selbu_product_customer_prices(bigint[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_selbu_product_customer_prices(bigint[])
  TO service_role;

REVOKE ALL ON FUNCTION public.get_selbu_public_product_customer_prices(bigint[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_selbu_public_product_customer_prices(bigint[])
  TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.get_selbu_product_customer_prices(bigint[]) IS
  'Internal seller-price calculation helper. Service-role only; do not expose through the Data API.';
COMMENT ON FUNCTION public.get_selbu_public_product_customer_prices(bigint[]) IS
  'Public catalogue pricing RPC. Returns customer-facing prices only; never returns seller base or effective prices.';

COMMIT;
