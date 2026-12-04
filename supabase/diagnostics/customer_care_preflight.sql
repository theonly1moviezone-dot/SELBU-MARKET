-- SELBU MARKET Customer Care Command Center
-- READ-ONLY PREFLIGHT: run this in Supabase SQL Editor before applying any migration.
-- This script does not INSERT, UPDATE, DELETE, CREATE, ALTER, or DROP anything.

-- 1) Confirm the key tables exist.
SELECT
  required.table_name,
  to_regclass('public.' || required.table_name) IS NOT NULL AS exists
FROM (VALUES
  ('customer_support_requests'),
  ('support_staff_memberships'),
  ('support_access_audit_logs'),
  ('support_ticket_assignments'),
  ('orders'),
  ('order_items'),
  ('marketplace_payment_transactions'),
  ('marketplace_payment_receipts'),
  ('marketplace_refund_transactions'),
  ('marketplace_order_events'),
  ('order_cancellation_requests'),
  ('order_item_refund_requests'),
  ('seller_applications'),
  ('seller_payout_eligibility')
) AS required(table_name)
ORDER BY required.table_name;

-- 2) Inspect columns for the tables the unified workspace may consume.
SELECT
  c.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.is_nullable
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.table_name IN (
    'customer_support_requests',
    'support_staff_memberships',
    'support_access_audit_logs',
    'support_ticket_assignments',
    'orders',
    'order_items',
    'marketplace_payment_transactions',
    'marketplace_payment_receipts',
    'marketplace_refund_transactions',
    'marketplace_order_events',
    'order_cancellation_requests',
    'order_item_refund_requests',
    'seller_applications',
    'seller_payout_eligibility'
  )
ORDER BY c.table_name, c.ordinal_position;

-- 3) Inspect RLS enablement and all existing policies on those tables.
SELECT
  cls.relname AS table_name,
  cls.relrowsecurity AS rls_enabled,
  cls.relforcerowsecurity AS rls_forced,
  pol.polname AS policy_name,
  CASE pol.polcmd
    WHEN 'r' THEN 'SELECT'
    WHEN 'a' THEN 'INSERT'
    WHEN 'w' THEN 'UPDATE'
    WHEN 'd' THEN 'DELETE'
    WHEN '*' THEN 'ALL'
    ELSE pol.polcmd::text
  END AS command,
  pg_get_userbyid(pol.polroles[1]) AS first_policy_role,
  pg_get_expr(pol.polqual, pol.polrelid) AS using_expression,
  pg_get_expr(pol.polwithcheck, pol.polrelid) AS with_check_expression
FROM pg_class cls
JOIN pg_namespace ns ON ns.oid = cls.relnamespace
LEFT JOIN pg_policy pol ON pol.polrelid = cls.oid
WHERE ns.nspname = 'public'
  AND cls.relkind = 'r'
  AND cls.relname IN (
    'customer_support_requests',
    'support_staff_memberships',
    'support_access_audit_logs',
    'support_ticket_assignments',
    'orders',
    'order_items',
    'marketplace_payment_transactions',
    'marketplace_payment_receipts',
    'marketplace_refund_transactions',
    'marketplace_order_events',
    'order_cancellation_requests',
    'order_item_refund_requests',
    'seller_applications',
    'seller_payout_eligibility'
  )
ORDER BY cls.relname, pol.polname;

-- 4) Inspect Customer Care RPC signatures and execution grants.
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS arguments,
  pg_get_function_result(p.oid) AS result_type,
  p.prosecdef AS security_definer,
  p.proconfig AS function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND (
    p.proname LIKE 'customer_care_%'
    OR p.proname LIKE 'support_%'
  )
ORDER BY p.proname, arguments;

-- 5) Check whether the Supabase migration history table exists and show recent entries.
SELECT
  to_regclass('supabase_migrations.schema_migrations') AS migration_history_table;

SELECT *
FROM supabase_migrations.schema_migrations
ORDER BY version DESC
LIMIT 30;
