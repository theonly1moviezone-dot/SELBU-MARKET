-- Consolidate authenticated account-role resolution into one read-only RPC.
-- This reduces repeated server round-trips without weakening database authorization.
CREATE OR REPLACE FUNCTION public.platform_my_access_context_v1()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT pg_catalog.jsonb_build_object(
    'account_status', COALESCE((
      SELECT a.status FROM public.platform_account_access a
      WHERE a.user_id = auth.uid()
    ), 'active'),
    'is_platform_super_admin', EXISTS (
      SELECT 1 FROM public.platform_super_admins a
      WHERE a.user_id = auth.uid()
    ),
    'is_marketplace_admin', EXISTS (
      SELECT 1 FROM public.marketplace_admins ma
      WHERE ma.user_id = auth.uid()
    ),
    'staff_role', (
      SELECT m.role FROM public.support_staff_memberships m
      WHERE m.user_id = auth.uid() AND m.is_active = true
      LIMIT 1
    ),
    'roles', COALESCE((
      SELECT pg_catalog.jsonb_agg(r.role ORDER BY r.role)
      FROM public.user_account_roles r
      WHERE r.user_id = auth.uid() AND r.is_active = true
    ), '[]'::jsonb),
    'active_mode', (
      SELECT p.active_mode FROM public.user_account_preferences p
      WHERE p.user_id = auth.uid()
    ),
    'seller_status', (
      SELECT sa.status FROM public.seller_applications sa
      WHERE sa.user_id = auth.uid()
      LIMIT 1
    )
  )
  WHERE auth.uid() IS NOT NULL;
$function$;

REVOKE ALL ON FUNCTION public.platform_my_access_context_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_my_access_context_v1() TO authenticated;

COMMENT ON FUNCTION public.platform_my_access_context_v1() IS
  'Returns only the current authenticated user account status, own active buyer/seller roles, own seller application status, own staff role and own platform super-admin flag.';
