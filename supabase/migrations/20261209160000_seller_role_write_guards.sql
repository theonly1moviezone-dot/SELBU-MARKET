-- Close seller-write paths that predate the authoritative role table.
-- Existing seller_applications approval remains necessary, but is no longer
-- sufficient after a seller role has been deactivated.

-- Product media has direct browser INSERT/DELETE grants. Keep public SELECT
-- access governed by the existing approved-product policy; restrict only writes
-- by an owner whose authoritative Seller role is inactive.
DROP POLICY IF EXISTS "SELBU active seller role required for product media" ON public.product_media;
DROP POLICY IF EXISTS "SELBU active seller role required for product media inserts" ON public.product_media;
DROP POLICY IF EXISTS "SELBU active seller role required for product media deletes" ON public.product_media;

CREATE POLICY "SELBU active seller role required for product media inserts"
  ON public.product_media AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    seller_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.user_account_roles r
      WHERE r.user_id = (SELECT auth.uid())
        AND r.role = 'seller' AND r.is_active = true
    )
  );

CREATE POLICY "SELBU active seller role required for product media deletes"
  ON public.product_media AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (
    seller_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.user_account_roles r
      WHERE r.user_id = (SELECT auth.uid())
        AND r.role = 'seller' AND r.is_active = true
    )
  );

-- Discount offers are changed through SECURITY DEFINER seller RPCs, so enforce
-- the role at the table boundary as well as in the RPC.
CREATE OR REPLACE FUNCTION public.selbu_require_active_seller_for_offer_write_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner uuid;
BEGIN
  IF auth.role() = 'service_role' OR public.selbu_is_marketplace_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_owner := OLD.seller_id;
  ELSE
    v_owner := NEW.seller_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = v_owner AND r.role = 'seller' AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'Active seller permission is required to manage product offers.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_require_active_seller_for_offer_write ON public.product_price_offers;
CREATE TRIGGER selbu_require_active_seller_for_offer_write
BEFORE INSERT OR UPDATE OR DELETE ON public.product_price_offers
FOR EACH ROW EXECUTE FUNCTION public.selbu_require_active_seller_for_offer_write_v1();

-- A payment callback or admin reinstatement cannot activate Premium for an
-- account that no longer has an active Seller role.
CREATE OR REPLACE FUNCTION public.selbu_require_active_seller_for_premium_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status = 'active' AND NOT EXISTS (
    SELECT 1 FROM public.user_account_roles r
    WHERE r.user_id = NEW.seller_id AND r.role = 'seller' AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'Active seller permission is required for Premium membership.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_require_active_seller_for_premium ON public.premium_subscriptions;
CREATE TRIGGER selbu_require_active_seller_for_premium
BEFORE INSERT OR UPDATE OF status ON public.premium_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.selbu_require_active_seller_for_premium_v1();

REVOKE ALL ON FUNCTION public.selbu_require_active_seller_for_offer_write_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_require_active_seller_for_premium_v1() FROM PUBLIC, anon, authenticated;
