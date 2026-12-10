-- SELBU MARKET combined release acceptance checks
-- READ ONLY: safe to run on a disposable local Supabase database or a reviewed
-- staging clone. This script does not create, alter, grant, revoke or delete.
-- A missing object is reported as a failed check; reconcile against the
-- reviewed schema baseline before interpreting the result.

WITH expected_objects(kind, object_name) AS (
  VALUES
    ('table','public.products'),
    ('table','public.seller_applications'),
    ('table','public.marketplace_admins'),
    ('table','public.customer_support_requests'),
    ('table','public.support_staff_memberships'),
    ('table','public.support_access_audit_logs'),
    ('table','public.orders'),
    ('table','public.order_items'),
    ('table','public.product_media'),
    ('table','public.marketplace_services'),
    ('table','public.service_bookings'),
    ('table','public.user_account_roles'),
    ('table','public.user_account_preferences'),
    ('table','public.user_account_role_events'),
    ('table','public.user_cart_items'),
    ('function','public.search_selbu_marketplace_products(text,text,numeric,numeric,text,integer,integer)'),
    ('function','public.account_my_access_v1()'),
    ('function','public.account_enable_buyer_v1()'),
    ('function','public.account_set_active_mode_v1(text)'),
    ('function','public.account_deactivate_seller_v1()'),
    ('function','public.platform_my_access_context_v1()'),
    ('function','public.get_my_seller_commission_summary_v1()'),
    ('function','public.customer_care_assert_staff_access(text,integer,integer)')
),
resolved AS (
  SELECT kind, object_name,
    CASE WHEN kind = 'table' THEN to_regclass(object_name) IS NOT NULL
         WHEN kind = 'function' THEN to_regprocedure(object_name) IS NOT NULL
         ELSE false END AS exists
  FROM expected_objects
)
SELECT 'required_object' AS check_group,
       object_name AS subject,
       CASE WHEN exists THEN 'PASS' ELSE 'FAIL' END AS result,
       CASE WHEN exists THEN 'Object exists' ELSE 'Required object missing from this schema' END AS detail
FROM resolved
ORDER BY object_name;

-- Every public base table must have RLS enabled.
SELECT 'public_table_rls' AS check_group,
       format('%I.%I', n.nspname, c.relname) AS subject,
       CASE WHEN c.relrowsecurity THEN 'PASS' ELSE 'FAIL' END AS result,
       CASE WHEN c.relrowsecurity THEN 'RLS enabled' ELSE 'RLS is disabled' END AS detail
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;

-- Report sensitive private tables that intentionally should not have broad
-- browser policies. Confirm no anon/authenticated table grants exist unless
-- a documented RPC/view path requires them.
SELECT 'private_table_policy_review' AS check_group,
       p.tablename AS subject,
       'REVIEW' AS result,
       format('RLS=%s; policies=%s', c.relrowsecurity, count(p.policyname)) AS detail
FROM pg_catalog.pg_tables t
JOIN pg_catalog.pg_namespace n ON n.nspname=t.schemaname
JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relname=t.tablename
LEFT JOIN pg_catalog.pg_policies p ON p.schemaname=t.schemaname AND p.tablename=t.tablename
WHERE t.schemaname='public'
  AND t.tablename IN (
    'service_booking_private','support_ticket_internal_notes',
    'support_ticket_assignments','support_access_audit_logs',
    'platform_account_access','platform_super_admins',
    'platform_staff_audit_logs','platform_staff_invitations',
    'seller_delivery_data_access_logs','product_moderation_audit_logs'
  )
GROUP BY p.tablename,c.relrowsecurity
ORDER BY p.tablename;

-- SECURITY DEFINER functions callable by browser roles require individual
-- review. Do not blanket-revoke: some public catalogue and authenticated
-- workflow RPCs are intentional and must be protected by their own checks.
SELECT 'security_definer_grant_review' AS check_group,
       p.oid::regprocedure::text AS subject,
       'REVIEW' AS result,
       format('anon_execute=%s; authenticated_execute=%s',
         has_function_privilege('anon',p.oid,'EXECUTE'),
         has_function_privilege('authenticated',p.oid,'EXECUTE')) AS detail
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public'
  AND p.prosecdef
  AND (has_function_privilege('anon',p.oid,'EXECUTE')
       OR has_function_privilege('authenticated',p.oid,'EXECUTE'))
ORDER BY p.oid::regprocedure::text;

-- Customer Care access helper must not be directly executable by browser roles.
SELECT 'customer_care_helper_grants' AS check_group,
       'public.customer_care_assert_staff_access(text,integer,integer)' AS subject,
       CASE WHEN NOT has_function_privilege('anon','public.customer_care_assert_staff_access(text,integer,integer)','EXECUTE')
              AND NOT has_function_privilege('authenticated','public.customer_care_assert_staff_access(text,integer,integer)','EXECUTE')
              AND has_function_privilege('service_role','public.customer_care_assert_staff_access(text,integer,integer)','EXECUTE')
            THEN 'PASS' ELSE 'FAIL' END AS result,
       'Expected: service_role only; staff RPCs call the helper within their trusted definer context' AS detail;

-- Trigger presence checks for critical ownership and moderation barriers.
WITH expected_triggers(table_name, trigger_name) AS (
  VALUES
    ('products','selbu_guard_product_listing'),
    ('products','selbu_require_active_seller_role_for_product_write'),
    ('orders','selbu_require_buyer_role_for_order'),
    ('service_bookings','selbu_require_buyer_role_for_service_booking')
)
SELECT 'critical_trigger' AS check_group,
       format('public.%I:%I', e.table_name, e.trigger_name) AS subject,
       CASE WHEN t.oid IS NOT NULL THEN 'PASS' ELSE 'FAIL' END AS result,
       CASE WHEN t.oid IS NOT NULL THEN 'Trigger is installed' ELSE 'Required trigger is missing' END AS detail
FROM expected_triggers e
LEFT JOIN pg_catalog.pg_trigger t
  ON t.tgname=e.trigger_name
 AND t.tgrelid=to_regclass(format('public.%I',e.table_name))
 AND NOT t.tgisinternal
ORDER BY subject;
