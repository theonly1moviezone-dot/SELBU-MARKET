-- Seller-scoped lifetime commission aggregates for SELBU AI and seller insights.
-- SECURITY INVOKER preserves the table's seller_id = auth.uid() RLS boundary.
CREATE OR REPLACE FUNCTION public.get_my_seller_commission_summary_v1()
RETURNS TABLE (
  records_count bigint,
  gross_sales_total numeric,
  commission_recorded_total numeric,
  seller_net_total numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT
    count(*)::bigint,
    coalesce(sum(gross_amount), 0)::numeric,
    coalesce(sum(commission_amount), 0)::numeric,
    coalesce(sum(net_amount), 0)::numeric
  FROM public.seller_payout_eligibility
  WHERE seller_id = auth.uid();
$function$;

REVOKE ALL ON FUNCTION public.get_my_seller_commission_summary_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_seller_commission_summary_v1() TO authenticated;

COMMENT ON FUNCTION public.get_my_seller_commission_summary_v1() IS
  'Returns lifetime aggregate payout-eligibility and recorded commission amounts for the current authenticated seller only. It is not proof of payout transfer.';
