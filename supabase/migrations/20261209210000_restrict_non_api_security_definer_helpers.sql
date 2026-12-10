-- Reduce the exposed SECURITY DEFINER surface without breaking public catalogue reads.
-- Public product/search/pricing helpers and selbu_is_marketplace_admin() remain
-- executable by anon because public marketplace reads and RLS policies depend on them.

BEGIN;

-- These helpers return whether the currently authenticated user is an order
-- participant. Guests have no reason to call them.
REVOKE ALL ON FUNCTION public.is_order_buyer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_order_seller(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_order_buyer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_order_seller(uuid) TO authenticated;

-- Event-trigger and row-trigger functions are invoked by PostgreSQL itself.
-- They are not application RPC endpoints and must not be directly executable
-- by browser roles.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_guard_product_listing() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.selbu_record_product_truthfulness_declaration() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.is_order_buyer(uuid) IS
  'Authenticated-only helper: true only when auth.uid() is the buyer for the supplied order.';
COMMENT ON FUNCTION public.is_order_seller(uuid) IS
  'Authenticated-only helper: true only when auth.uid() is a seller for an item in the supplied order.';
COMMENT ON FUNCTION public.rls_auto_enable() IS
  'Internal PostgreSQL event-trigger function. Not a callable application RPC.';
COMMENT ON FUNCTION public.selbu_guard_product_listing() IS
  'Internal products-table trigger enforcing seller listing integrity and moderation rules.';
COMMENT ON FUNCTION public.selbu_record_product_truthfulness_declaration() IS
  'Internal products-table trigger recording seller truthfulness declarations.';

COMMIT;
