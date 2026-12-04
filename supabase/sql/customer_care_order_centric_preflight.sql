-- SELBU MARKET: Customer Care / Order-Centric implementation preflight
-- READ ONLY. Run this in Supabase SQL Editor and share the complete results.
-- This script does NOT create, alter, update, or delete anything.

-- 1) Commerce/support tables and their columns, types, defaults and nullability.
select
  c.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and (
    c.table_name ilike '%order%'
    or c.table_name ilike '%product%'
    or c.table_name ilike '%seller%'
    or c.table_name ilike '%profile%'
    or c.table_name ilike '%payment%'
    or c.table_name ilike '%transaction%'
    or c.table_name ilike '%receipt%'
    or c.table_name ilike '%delivery%'
    or c.table_name ilike '%shipping%'
    or c.table_name ilike '%refund%'
    or c.table_name ilike '%support%'
    or c.table_name ilike '%event%'
    or c.table_name ilike '%wallet%'
  )
order by c.table_name, c.ordinal_position;

-- 2) Foreign-key relationships for commerce and support tables.
select
  tc.table_name,
  kcu.column_name,
  ccu.table_name as foreign_table_name,
  ccu.column_name as foreign_column_name,
  rc.update_rule,
  rc.delete_rule,
  tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu
  on kcu.constraint_schema = tc.constraint_schema
 and kcu.constraint_name = tc.constraint_name
join information_schema.constraint_column_usage ccu
  on ccu.constraint_schema = tc.constraint_schema
 and ccu.constraint_name = tc.constraint_name
left join information_schema.referential_constraints rc
  on rc.constraint_schema = tc.constraint_schema
 and rc.constraint_name = tc.constraint_name
where tc.constraint_type = 'FOREIGN KEY'
  and tc.table_schema = 'public'
  and (
    tc.table_name ilike '%order%'
    or tc.table_name ilike '%product%'
    or tc.table_name ilike '%seller%'
    or tc.table_name ilike '%payment%'
    or tc.table_name ilike '%transaction%'
    or tc.table_name ilike '%delivery%'
    or tc.table_name ilike '%shipping%'
    or tc.table_name ilike '%refund%'
    or tc.table_name ilike '%support%'
    or tc.table_name ilike '%event%'
  )
order by tc.table_name, kcu.column_name;

-- 3) Primary keys, unique constraints and check constraints on relevant tables.
select
  tc.table_name,
  tc.constraint_type,
  tc.constraint_name,
  pg_get_constraintdef(pc.oid, true) as definition
from information_schema.table_constraints tc
join pg_namespace n on n.nspname = tc.constraint_schema
join pg_class t on t.relname = tc.table_name and t.relnamespace = n.oid
join pg_constraint pc on pc.conrelid = t.oid and pc.conname = tc.constraint_name
where tc.table_schema = 'public'
  and (
    tc.table_name ilike '%order%'
    or tc.table_name ilike '%product%'
    or tc.table_name ilike '%seller%'
    or tc.table_name ilike '%payment%'
    or tc.table_name ilike '%transaction%'
    or tc.table_name ilike '%delivery%'
    or tc.table_name ilike '%shipping%'
    or tc.table_name ilike '%refund%'
    or tc.table_name ilike '%support%'
    or tc.table_name ilike '%event%'
  )
order by tc.table_name, tc.constraint_type, tc.constraint_name;

-- 4) RLS state and policies for relevant tables.
select
  cls.relname as table_name,
  cls.relrowsecurity as rls_enabled,
  cls.relforcerowsecurity as rls_forced,
  pol.polname as policy_name,
  case pol.polcmd
    when 'r' then 'SELECT'
    when 'a' then 'INSERT'
    when 'w' then 'UPDATE'
    when 'd' then 'DELETE'
    when '*' then 'ALL'
    else null
  end as command,
  pg_get_expr(pol.polqual, pol.polrelid) as using_expression,
  pg_get_expr(pol.polwithcheck, pol.polrelid) as with_check_expression
from pg_class cls
join pg_namespace ns on ns.oid = cls.relnamespace
left join pg_policy pol on pol.polrelid = cls.oid
where ns.nspname = 'public'
  and cls.relkind = 'r'
  and (
    cls.relname ilike '%order%'
    or cls.relname ilike '%product%'
    or cls.relname ilike '%seller%'
    or cls.relname ilike '%payment%'
    or cls.relname ilike '%transaction%'
    or cls.relname ilike '%delivery%'
    or cls.relname ilike '%shipping%'
    or cls.relname ilike '%refund%'
    or cls.relname ilike '%support%'
    or cls.relname ilike '%event%'
  )
order by cls.relname, pol.polname;

-- 5) Existing functions/RPCs related to orders, payments, refunds and Customer Care.
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  pg_get_function_result(p.oid) as return_type,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and (
    p.proname ilike '%order%'
    or p.proname ilike '%payment%'
    or p.proname ilike '%refund%'
    or p.proname ilike '%delivery%'
    or p.proname ilike '%customer_care%'
    or p.proname ilike '%seller%'
  )
order by p.proname, arguments;
