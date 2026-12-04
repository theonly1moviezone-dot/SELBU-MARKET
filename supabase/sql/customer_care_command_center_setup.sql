-- SELBU MARKET CUSTOMER CARE COMMAND CENTER - ONE-TIME SQL EDITOR DEPLOYMENT
-- Confirmed live baseline: v2 Customer Care RPCs are present; v3 assignment/MFA RPCs were not present in the supplied diagnostic.
-- Run this complete file once in Supabase SQL Editor.
-- It combines phase 1.2 (MFA + ticket assignment) followed by phase 1.3 (command center workflow).
-- It does not delete customer, seller, order, payment, wallet or product records.
-- Review the file and ensure you are connected to the intended Supabase project before running.

-- ============================================================
-- PHASE 1.2: MFA enforcement, case assignment and rate limits
-- ============================================================

-- Customer Care security hardening phase 1.2.
-- Adds MFA enforcement, case-scoped ticket access, and RPC rate limits.
-- Apply only after reviewing this migration against the live Supabase schema.
-- No customer identity, order, payment, wallet, or provider records are modified.

-- Keep the audit trail append-only for browser roles and record ticket claims.
alter table public.support_access_audit_logs
  drop constraint if exists support_access_audit_logs_action_check;

alter table public.support_access_audit_logs
  add constraint support_access_audit_logs_action_check
  check (action in (
    'list_requests',
    'view_request_detail',
    'update_request_status',
    'claim_request'
  ));

create table if not exists public.support_ticket_assignments (
  request_id uuid primary key
    references public.customer_support_requests(id) on delete cascade,
  assigned_to uuid not null
    references auth.users(id) on delete restrict,
  assigned_by uuid not null
    references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default pg_catalog.now()
);

alter table public.support_ticket_assignments enable row level security;
revoke all on public.support_ticket_assignments from public, anon, authenticated;

-- Internal guard used only by the SECURITY DEFINER RPCs below.
-- Requires an authenticated, active staff member with an MFA-verified AAL2 session.
-- Rate limits are enforced per staff identity and action using the audit trail.
create or replace function public.customer_care_assert_staff_access(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_recent_count bigint;
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA_REQUIRED: staff must complete MFA before accessing Customer Care'
      using errcode = '42501';
  end if;

  select m.role
    into v_role
  from public.support_staff_memberships m
  where m.user_id = v_actor
    and m.is_active = true;

  if not found then
    raise exception 'Active Customer Care staff membership required'
      using errcode = '42501';
  end if;

  if p_action not in (
    'list_requests',
    'view_request_detail',
    'update_request_status',
    'claim_request'
  ) or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid Customer Care access policy'
      using errcode = '22023';
  end if;

  -- Serialize concurrent calls for the same actor/action so parallel
  -- requests cannot all pass the same rate-limit count simultaneously.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_actor::text),
    pg_catalog.hashtext(p_action)
  );

  select count(*)
    into v_recent_count
  from public.support_access_audit_logs l
  where l.actor_user_id = v_actor
    and l.action = p_action
    and l.created_at >= pg_catalog.now()
      - pg_catalog.make_interval(secs => p_window_seconds);

  if v_recent_count >= p_limit then
    raise exception 'RATE_LIMITED: too many Customer Care actions; wait and retry'
      using errcode = 'P4290';
  end if;

  return v_role;
end;
$$;

revoke all on function public.customer_care_assert_staff_access(text, integer, integer)
  from public, anon, authenticated;

-- A staff member may see the unassigned queue and tickets assigned to them.
-- Supervisors may see the full metadata queue, but detail access is still audited.
create or replace function public.customer_care_staff_list_requests_v3()
returns table (
  id uuid,
  reference_number text,
  full_name text,
  email_masked text,
  phone_masked text,
  category text,
  order_number text,
  subject text,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  assigned_to_me boolean,
  unassigned boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  v_role := public.customer_care_assert_staff_access('list_requests', 20, 60);

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values (v_actor, 'list_requests',
    jsonb_build_object('source', 'staff_dashboard_v3'));

  return query
  select
    r.id,
    r.reference_number,
    case
      when a.request_id is null and v_role <> 'supervisor' then 'Mteja'
      else r.full_name
    end,
    case
      when a.request_id is null and v_role <> 'supervisor' then 'Hidden'
      when r.email is null or pg_catalog.strpos(r.email, '@') = 0 then 'Hidden'
      else pg_catalog.left(r.email, 1) || '***@' || pg_catalog.split_part(r.email, '@', 2)
    end,
    case
      when a.request_id is null and v_role <> 'supervisor' then 'Hidden'
      when pg_catalog.length(pg_catalog.regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g')) < 4 then 'Hidden'
      else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g'), 4)
    end,
    r.category,
    case
      when a.request_id is null and v_role <> 'supervisor' then null
      else r.order_number
    end,
    r.subject,
    r.status,
    r.created_at,
    r.updated_at,
    (a.assigned_to = v_actor),
    (a.request_id is null)
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where a.request_id is null
     or a.assigned_to = v_actor
     or v_role = 'supervisor'
  order by r.created_at desc
  limit 200;
end;
$$;

-- Claiming is atomic. A ticket already claimed by another staff member cannot
-- be taken over through this RPC.
create or replace function public.customer_care_staff_claim_request_v3(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_assigned_to uuid;
  v_inserted integer;
begin
  perform public.customer_care_assert_staff_access('claim_request', 10, 60);

  if p_request_id is null then
    raise exception 'Support request ID is required' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.customer_support_requests r where r.id = p_request_id
  ) then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  insert into public.support_ticket_assignments(request_id, assigned_to, assigned_by)
  values (p_request_id, v_actor, v_actor)
  on conflict (request_id) do nothing;

  get diagnostics v_inserted = row_count;

  select a.assigned_to
    into v_assigned_to
  from public.support_ticket_assignments a
  where a.request_id = p_request_id;

  if v_assigned_to is distinct from v_actor then
    raise exception 'This request is already assigned to another staff member'
      using errcode = '42501';
  end if;

  -- Log every successful claim call, including an idempotent repeat,
  -- so repeated requests remain covered by the per-action rate limit.
  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'claim_request', p_request_id,
    jsonb_build_object('assigned_to', v_actor, 'new_assignment', v_inserted > 0));
end;
$$;

create or replace function public.customer_care_staff_get_request_detail_v3(p_request_id uuid)
returns table (
  id uuid,
  reference_number text,
  subject text,
  category text,
  description text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_reference text;
  v_subject text;
  v_category text;
  v_description text;
  v_status text;
  v_created_at timestamptz;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('view_request_detail', 30, 60);

  if p_request_id is null then
    raise exception 'Support request ID is required' using errcode = '22023';
  end if;

  select r.reference_number, r.subject, r.category, r.description, r.status,
         r.created_at, a.assigned_to
    into v_reference, v_subject, v_category, v_description, v_status,
         v_created_at, v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  if v_assigned_to is distinct from v_actor and v_role <> 'supervisor' then
    raise exception 'Claim this request before viewing its details'
      using errcode = '42501';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'view_request_detail', p_request_id,
    jsonb_build_object('reference_number', v_reference));

  return query
  select p_request_id, v_reference, v_subject, v_category, v_description,
         v_status, v_created_at;
end;
$$;

create or replace function public.customer_care_staff_update_request_status_v3(
  p_request_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_status text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('update_request_status', 10, 60);

  if p_request_id is null or p_status is null
     or p_status not in ('Open', 'In Progress', 'Awaiting Customer Response', 'Resolved', 'Closed') then
    raise exception 'Valid support request ID and status are required' using errcode = '22023';
  end if;

  if v_role = 'agent'
     and p_status not in ('Open', 'In Progress', 'Awaiting Customer Response') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role = 'senior_agent'
     and p_status not in ('Open', 'In Progress', 'Awaiting Customer Response', 'Resolved') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role not in ('agent', 'senior_agent', 'supervisor', 'support_admin') then
    raise exception 'Invalid Customer Care staff role' using errcode = '42501';
  end if;

  select r.status, a.assigned_to
    into v_old_status, v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id
  for update of r;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  if v_assigned_to is distinct from v_actor and v_role <> 'supervisor' then
    raise exception 'Claim this request before changing its status'
      using errcode = '42501';
  end if;

  if v_old_status is distinct from p_status then
    update public.customer_support_requests
      set status = p_status, updated_at = pg_catalog.now()
    where id = p_request_id;
  end if;

  -- Record successful attempts even when the selected status was unchanged.
  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'update_request_status', p_request_id,
    jsonb_build_object(
      'old_status', v_old_status,
      'new_status', p_status,
      'changed', v_old_status is distinct from p_status,
      'staff_role', v_role
    ));
end;
$$;

-- Remove client access to earlier RPC versions and expose only the new API.
revoke all on function public.customer_care_staff_list_requests_v2() from public, anon, authenticated;
revoke all on function public.customer_care_staff_get_request_detail_v2(uuid) from public, anon, authenticated;
revoke all on function public.customer_care_staff_update_request_status_v2(uuid, text) from public, anon, authenticated;

revoke all on function public.customer_care_staff_list_requests_v3() from public, anon;
revoke all on function public.customer_care_staff_claim_request_v3(uuid) from public, anon;
revoke all on function public.customer_care_staff_get_request_detail_v3(uuid) from public, anon;
revoke all on function public.customer_care_staff_update_request_status_v3(uuid, text) from public, anon;

grant execute on function public.customer_care_staff_list_requests_v3() to authenticated;
grant execute on function public.customer_care_staff_claim_request_v3(uuid) to authenticated;
grant execute on function public.customer_care_staff_get_request_detail_v3(uuid) to authenticated;
grant execute on function public.customer_care_staff_update_request_status_v3(uuid, text) to authenticated;


-- ============================================================
-- PHASE 1.3: Customer Care Command Center and messaging
-- ============================================================

-- SELBU MARKET Customer Care Command Center - phase 1.3
-- DEPENDENCY: apply 20261204140000_customer_care_mfa_assignment_rate_limits.sql first.
-- Additive only: preserves existing customer requests, orders, payments and seller records.
-- All staff operations require an active staff membership and an AAL2 MFA session.

alter table public.customer_support_requests
  add column if not exists priority text not null default 'normal',
  add column if not exists department text not null default 'general',
  add column if not exists escalation_level integer not null default 0,
  add column if not exists sla_due_at timestamptz,
  add column if not exists first_response_at timestamptz,
  add column if not exists resolved_at timestamptz,
  add column if not exists closed_at timestamptz,
  add column if not exists last_message_at timestamptz,
  add column if not exists satisfaction_rating integer,
  add column if not exists satisfaction_feedback text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.customer_support_requests'::regclass
      and conname = 'customer_support_requests_priority_check'
  ) then
    alter table public.customer_support_requests
      add constraint customer_support_requests_priority_check
      check (priority in ('low','normal','high','urgent'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.customer_support_requests'::regclass
      and conname = 'customer_support_requests_department_check'
  ) then
    alter table public.customer_support_requests
      add constraint customer_support_requests_department_check
      check (department in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.customer_support_requests'::regclass
      and conname = 'customer_support_requests_escalation_level_check'
  ) then
    alter table public.customer_support_requests
      add constraint customer_support_requests_escalation_level_check
      check (escalation_level between 0 and 5);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.customer_support_requests'::regclass
      and conname = 'customer_support_requests_satisfaction_rating_check'
  ) then
    alter table public.customer_support_requests
      add constraint customer_support_requests_satisfaction_rating_check
      check (satisfaction_rating is null or satisfaction_rating between 1 and 5);
  end if;
end;
$$;

-- Set first-response SLA targets from ticket priority.
create or replace function public.customer_care_set_ticket_sla()
returns trigger
language plpgsql
set search_path = ''
as $sla$
begin
  if tg_op = 'INSERT' then
    new.sla_due_at := pg_catalog.now() + case new.priority
      when 'urgent' then interval '15 minutes'
      when 'high' then interval '1 hour'
      when 'normal' then interval '4 hours'
      else interval '24 hours'
    end;
  elsif new.priority is distinct from old.priority or new.sla_due_at is null then
    new.sla_due_at := pg_catalog.now() + case new.priority
      when 'urgent' then interval '15 minutes'
      when 'high' then interval '1 hour'
      when 'normal' then interval '4 hours'
      else interval '24 hours'
    end;
  end if;
  return new;
end;
$sla$;

drop trigger if exists customer_care_ticket_sla_trigger on public.customer_support_requests;
create trigger customer_care_ticket_sla_trigger
before insert or update of priority on public.customer_support_requests
for each row execute function public.customer_care_set_ticket_sla();

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.customer_support_requests(id) on delete cascade,
  sender_user_id uuid not null references auth.users(id) on delete restrict,
  sender_kind text not null check (sender_kind in ('customer','staff')),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.support_ticket_internal_notes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.customer_support_requests(id) on delete cascade,
  author_user_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists support_ticket_messages_request_created_idx
  on public.support_ticket_messages(request_id, created_at);
create index if not exists support_ticket_internal_notes_request_created_idx
  on public.support_ticket_internal_notes(request_id, created_at);
create index if not exists customer_support_requests_dashboard_idx
  on public.customer_support_requests(status, priority, created_at desc);
create index if not exists customer_support_requests_department_idx
  on public.customer_support_requests(department, created_at desc);

alter table public.support_ticket_messages enable row level security;
alter table public.support_ticket_internal_notes enable row level security;
revoke all on public.support_ticket_messages from public, anon, authenticated;
revoke all on public.support_ticket_internal_notes from public, anon, authenticated;

-- Expand the internal staff guard's action allowlist for the new audited workflows.
create or replace function public.customer_care_assert_staff_access(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $cc$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_recent_count bigint;
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA_REQUIRED: staff must complete MFA before accessing Customer Care'
      using errcode = '42501';
  end if;
  select m.role into v_role
  from public.support_staff_memberships m
  where m.user_id = v_actor and m.is_active = true;
  if not found then
    raise exception 'Active Customer Care staff membership required' using errcode = '42501';
  end if;
  if p_action not in (
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
    'list_team','update_ticket_fields'
  ) or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid Customer Care access policy' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_actor::text),
    pg_catalog.hashtext(p_action)
  );
  select count(*) into v_recent_count
  from public.support_access_audit_logs l
  where l.actor_user_id = v_actor
    and l.action = p_action
    and l.created_at >= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds);
  if v_recent_count >= p_limit then
    raise exception 'RATE_LIMITED: too many Customer Care actions; wait and retry'
      using errcode = 'P4290';
  end if;
  return v_role;
end;
$cc$;
revoke all on function public.customer_care_assert_staff_access(text,integer,integer) from public,anon,authenticated;

-- Expand the append-only audit vocabulary without exposing audit rows to browser roles.
alter table public.support_access_audit_logs
  drop constraint if exists support_access_audit_logs_action_check;
alter table public.support_access_audit_logs
  add constraint support_access_audit_logs_action_check
  check (action in (
    'list_requests',
    'view_request_detail',
    'update_request_status',
    'claim_request',
    'assign_ticket',
    'add_internal_note',
    'send_customer_reply',
    'customer_reply',
    'escalate_ticket',
    'list_team',
    'update_ticket_fields'
  ));

create or replace function public.customer_care_staff_list_requests_v4(
  p_search text default null,
  p_status text default null,
  p_priority text default null,
  p_department text default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  reference_number text,
  full_name text,
  email_masked text,
  phone_masked text,
  category text,
  order_number text,
  subject text,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  priority text,
  department text,
  escalation_level integer,
  sla_due_at timestamptz,
  last_message_at timestamptz,
  assigned_to uuid,
  assigned_to_me boolean,
  unassigned boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_search text := nullif(pg_catalog.btrim(coalesce(p_search,'')), '');
begin
  v_role := public.customer_care_assert_staff_access('list_requests', 20, 60);

  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'Invalid page size' using errcode = '22023';
  end if;

  if p_status is not null and p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved','Closed') then
    raise exception 'Invalid status filter' using errcode = '22023';
  end if;
  if p_priority is not null and p_priority not in ('low','normal','high','urgent') then
    raise exception 'Invalid priority filter' using errcode = '22023';
  end if;
  if p_department is not null and p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Invalid department filter' using errcode = '22023';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values (v_actor, 'list_requests', jsonb_build_object('source','customer_care_command_center_v4'));

  return query
  select
    r.id,
    r.reference_number,
    case when a.request_id is null and v_role not in ('supervisor','support_admin') then 'Mteja' else r.full_name end,
    case
      when a.request_id is null and v_role not in ('supervisor','support_admin') then 'Hidden'
      when r.email is null or pg_catalog.strpos(r.email,'@') = 0 then 'Hidden'
      else pg_catalog.left(r.email,1) || '***@' || pg_catalog.split_part(r.email,'@',2)
    end,
    case
      when a.request_id is null and v_role not in ('supervisor','support_admin') then 'Hidden'
      when pg_catalog.length(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g')) < 4 then 'Hidden'
      else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g'),4)
    end,
    r.category,
    case when a.request_id is null and v_role not in ('supervisor','support_admin') then null else r.order_number end,
    r.subject,
    r.status,
    r.created_at,
    r.updated_at,
    r.priority,
    r.department,
    r.escalation_level,
    r.sla_due_at,
    r.last_message_at,
    a.assigned_to,
    (a.assigned_to = v_actor),
    (a.request_id is null)
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where
    (a.request_id is null or a.assigned_to = v_actor or v_role in ('supervisor','support_admin'))
    and (p_status is null or r.status = p_status)
    and (p_priority is null or r.priority = p_priority)
    and (p_department is null or r.department = p_department)
    and (
      v_search is null
      or r.reference_number ilike '%' || v_search || '%'
      or r.subject ilike '%' || v_search || '%'
      or r.order_number ilike '%' || v_search || '%'
    )
  order by
    case r.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,
    r.created_at desc
  limit p_limit;
end;
$$;

create or replace function public.customer_care_staff_update_request_status_v4(
  p_request_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $status$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_status text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('update_request_status', 10, 60);
  if p_request_id is null or p_status is null
     or p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved','Closed') then
    raise exception 'Valid support request ID and status are required' using errcode = '22023';
  end if;
  if v_role = 'agent' and p_status not in ('Open','In Progress','Awaiting Customer Response') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role = 'senior_agent' and p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved') then
    raise exception 'Your staff role cannot set this status' using errcode = '42501';
  elsif v_role not in ('agent','senior_agent','supervisor','support_admin') then
    raise exception 'Invalid Customer Care staff role' using errcode = '42501';
  end if;
  select r.status,a.assigned_to into v_old_status,v_assigned_to
  from public.customer_support_requests r
  left join public.support_ticket_assignments a on a.request_id = r.id
  where r.id = p_request_id
  for update of r;
  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;
  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before changing its status' using errcode = '42501';
  end if;
  update public.customer_support_requests
  set status = p_status,
      updated_at = pg_catalog.now(),
      resolved_at = case when p_status = 'Resolved' then coalesce(resolved_at,pg_catalog.now()) when p_status in ('Open','In Progress','Awaiting Customer Response') then null else resolved_at end,
      closed_at = case when p_status = 'Closed' then coalesce(closed_at,pg_catalog.now()) when p_status <> 'Closed' then null else closed_at end
  where id = p_request_id;
  if v_old_status is distinct from p_status then
    insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
    values(v_actor,'update_request_status',p_request_id,jsonb_build_object(
      'old_status',v_old_status,'new_status',p_status,'staff_role',v_role
    ));
  end if;
end;
$status$;

create or replace function public.customer_care_staff_get_request_detail_v4(p_request_id uuid)
returns table (
  id uuid,
  reference_number text,
  full_name text,
  email_masked text,
  phone_masked text,
  category text,
  order_number text,
  subject text,
  description text,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  priority text,
  department text,
  escalation_level integer,
  sla_due_at timestamptz,
  assigned_to uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('view_request_detail', 30, 60);

  select a.assigned_to into v_assigned_to
  from public.support_ticket_assignments a
  where a.request_id = p_request_id;

  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before viewing its details' using errcode = '42501';
  end if;

  return query
  select r.id, r.reference_number, r.full_name,
    case when r.email is null or pg_catalog.strpos(r.email,'@') = 0 then 'Hidden'
      else pg_catalog.left(r.email,1) || '***@' || pg_catalog.split_part(r.email,'@',2) end,
    case when pg_catalog.length(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g')) < 4 then 'Hidden'
      else '***' || pg_catalog.right(pg_catalog.regexp_replace(coalesce(r.phone,''),'[^0-9]','','g'),4) end,
    r.category, r.order_number, r.subject, r.description, r.status, r.created_at,
    r.updated_at, r.priority, r.department, r.escalation_level, r.sla_due_at, v_assigned_to
  from public.customer_support_requests r
  where r.id = p_request_id;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (v_actor, 'view_request_detail', p_request_id, jsonb_build_object('source','detail_v4'));
end;
$$;

create or replace function public.customer_care_staff_get_conversation_v1(p_request_id uuid)
returns table (
  id uuid,
  entry_type text,
  sender_user_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
begin
  v_role := public.customer_care_assert_staff_access('view_request_detail', 30, 60);
  select a.assigned_to into v_assigned_to
  from public.support_ticket_assignments a where a.request_id = p_request_id;

  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before viewing its conversation' using errcode = '42501';
  end if;

  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'view_request_detail',p_request_id,jsonb_build_object('source','conversation_v1'));

  return query
  select m.id, 'message'::text, m.sender_user_id, m.body, m.created_at
  from public.support_ticket_messages m
  where m.request_id = p_request_id
  union all
  select n.id, 'internal_note'::text, n.author_user_id, n.body, n.created_at
  from public.support_ticket_internal_notes n
  where n.request_id = p_request_id
  order by created_at asc;
end;
$$;

create or replace function public.customer_care_staff_add_internal_note_v1(p_request_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
  v_id uuid;
begin
  v_role := public.customer_care_assert_staff_access('add_internal_note', 20, 60);
  if p_body is null or pg_catalog.char_length(pg_catalog.btrim(p_body)) not between 1 and 10000 then
    raise exception 'Note must contain 1 to 10000 characters' using errcode = '22023';
  end if;
  select a.assigned_to into v_assigned_to from public.support_ticket_assignments a where a.request_id = p_request_id;
  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before adding an internal note' using errcode = '42501';
  end if;
  insert into public.support_ticket_internal_notes(request_id,author_user_id,body)
  values(p_request_id,v_actor,pg_catalog.btrim(p_body)) returning id into v_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'add_internal_note',p_request_id,jsonb_build_object('note_id',v_id));
  return v_id;
end;
$$;

create or replace function public.customer_care_staff_send_reply_v1(p_request_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_assigned_to uuid;
  v_id uuid;
begin
  v_role := public.customer_care_assert_staff_access('send_customer_reply', 20, 60);
  if p_body is null or pg_catalog.char_length(pg_catalog.btrim(p_body)) not between 1 and 10000 then
    raise exception 'Reply must contain 1 to 10000 characters' using errcode = '22023';
  end if;
  select a.assigned_to into v_assigned_to from public.support_ticket_assignments a where a.request_id = p_request_id;
  if v_assigned_to is distinct from v_actor and v_role not in ('supervisor','support_admin') then
    raise exception 'Claim this request before replying' using errcode = '42501';
  end if;
  insert into public.support_ticket_messages(request_id,sender_user_id,sender_kind,body)
  values(p_request_id,v_actor,'staff',pg_catalog.btrim(p_body)) returning id into v_id;
  update public.customer_support_requests
  set last_message_at = pg_catalog.now(),
      first_response_at = coalesce(first_response_at,pg_catalog.now()),
      updated_at = pg_catalog.now()
  where id = p_request_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'send_customer_reply',p_request_id,jsonb_build_object('message_id',v_id));
  return v_id;
end;
$$;

create or replace function public.customer_care_staff_assign_request_v1(p_request_id uuid,p_assignee uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  v_role := public.customer_care_assert_staff_access('assign_ticket', 20, 60);
  if v_role not in ('supervisor','support_admin') then
    raise exception 'Supervisor permission required to assign tickets' using errcode = '42501';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.support_staff_memberships m
    where m.user_id = p_assignee and m.is_active = true
  ) then
    raise exception 'Assignee must be an active Customer Care staff member' using errcode = '22023';
  end if;
  if p_assignee is null then
    delete from public.support_ticket_assignments where request_id = p_request_id;
  else
    insert into public.support_ticket_assignments(request_id,assigned_to,assigned_by)
    values(p_request_id,p_assignee,v_actor)
    on conflict(request_id) do update
      set assigned_to = excluded.assigned_to,
          assigned_by = excluded.assigned_by,
          assigned_at = pg_catalog.now();
  end if;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'assign_ticket',p_request_id,jsonb_build_object('assigned_to',p_assignee));
end;
$$;

create or replace function public.customer_care_staff_list_team_v1()
returns table (
  user_id uuid,
  role text,
  display_name text
)
language plpgsql
security definer
set search_path = ''
as $cc$
declare
  v_role text;
begin
  v_role := public.customer_care_assert_staff_access('list_team', 10, 60);
  if v_role not in ('supervisor','support_admin') then
    raise exception 'Supervisor permission required to view team roster' using errcode = '42501';
  end if;
  insert into public.support_access_audit_logs(actor_user_id,action,details)
  values(auth.uid(),'list_team',jsonb_build_object('source','customer_care_team_roster'));
  return query
  select m.user_id, m.role,
    coalesce(
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'),''),
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'),''),
      'Support staff'
    )::text
  from public.support_staff_memberships m
  join auth.users u on u.id = m.user_id
  where m.is_active = true
  order by m.role, 3;
end;
$cc$;

create or replace function public.customer_care_staff_update_ticket_fields_v1(
  p_request_id uuid,
  p_priority text,
  p_department text
)
returns void
language plpgsql
security definer
set search_path = ''
as $cc$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_old_priority text;
  v_old_department text;
begin
  v_role := public.customer_care_assert_staff_access('update_ticket_fields', 15, 60);
  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'Senior staff permission required to change ticket priority or department' using errcode = '42501';
  end if;
  if p_priority is null or p_department is null
     or p_priority not in ('low','normal','high','urgent')
     or p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Invalid ticket priority or department' using errcode = '22023';
  end if;
  select r.priority,r.department into v_old_priority,v_old_department
  from public.customer_support_requests r
  where r.id = p_request_id
  for update;
  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;
  update public.customer_support_requests
  set priority = p_priority, department = p_department, updated_at = pg_catalog.now()
  where id = p_request_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'update_ticket_fields',p_request_id,jsonb_build_object(
    'old_priority',v_old_priority,'new_priority',p_priority,
    'old_department',v_old_department,'new_department',p_department
  ));
end;
$cc$;

create or replace function public.customer_care_staff_escalate_ticket_v1(p_request_id uuid,p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_level integer;
begin
  v_role := public.customer_care_assert_staff_access('escalate_ticket', 10, 60);
  if v_role not in ('senior_agent','supervisor','support_admin') then
    raise exception 'Senior staff permission required to escalate tickets' using errcode = '42501';
  end if;
  if p_reason is null or pg_catalog.char_length(pg_catalog.btrim(p_reason)) not between 5 and 1000 then
    raise exception 'Escalation reason must contain 5 to 1000 characters' using errcode = '22023';
  end if;
  update public.customer_support_requests
  set escalation_level = least(escalation_level + 1,5),
      priority = case when priority in ('low','normal') then 'high' else priority end,
      updated_at = pg_catalog.now()
  where id = p_request_id
  returning escalation_level into v_level;
  if not found then raise exception 'Support request not found' using errcode = 'P0002'; end if;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'escalate_ticket',p_request_id,jsonb_build_object('reason',pg_catalog.btrim(p_reason),'escalation_level',v_level));
end;
$$;

create or replace function public.customer_care_customer_get_conversation_v1(p_request_id uuid)
returns table (
  id uuid,
  sender_kind text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $cc$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.customer_support_requests r
    where r.id = p_request_id and r.user_id = v_actor
  ) then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;
  return query
  select m.id,m.sender_kind,m.body,m.created_at
  from public.support_ticket_messages m
  where m.request_id = p_request_id
  order by m.created_at asc;
end;
$cc$;

create or replace function public.customer_care_customer_send_reply_v1(p_request_id uuid,p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_body is null or pg_catalog.char_length(pg_catalog.btrim(p_body)) not between 1 and 10000 then
    raise exception 'Reply must contain 1 to 10000 characters' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.customer_support_requests r
    where r.id = p_request_id and r.user_id = v_actor and r.status <> 'Closed'
  ) then
    raise exception 'Support request not found or closed' using errcode = 'P0002';
  end if;
  insert into public.support_ticket_messages(request_id,sender_user_id,sender_kind,body)
  values(p_request_id,v_actor,'customer',pg_catalog.btrim(p_body)) returning id into v_id;
  update public.customer_support_requests
  set status = 'Open', resolved_at = null, last_message_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where id = p_request_id;
  insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
  values(v_actor,'customer_reply',p_request_id,jsonb_build_object('message_id',v_id));
  return v_id;
end;
$$;

-- No browser role receives direct table access. All staff reads/writes go through audited RPCs.
revoke all on function public.customer_care_staff_list_requests_v4(text,text,text,text,integer) from public,anon;
revoke all on function public.customer_care_staff_get_request_detail_v4(uuid) from public,anon;
revoke all on function public.customer_care_staff_update_request_status_v4(uuid,text) from public,anon;
revoke all on function public.customer_care_staff_get_conversation_v1(uuid) from public,anon;
revoke all on function public.customer_care_staff_add_internal_note_v1(uuid,text) from public,anon;
revoke all on function public.customer_care_staff_send_reply_v1(uuid,text) from public,anon;
revoke all on function public.customer_care_staff_assign_request_v1(uuid,uuid) from public,anon;

revoke all on function public.customer_care_staff_list_team_v1() from public,anon;
revoke all on function public.customer_care_staff_update_ticket_fields_v1(uuid,text,text) from public,anon;
revoke all on function public.customer_care_staff_escalate_ticket_v1(uuid,text) from public,anon;
revoke all on function public.customer_care_customer_get_conversation_v1(uuid) from public,anon;
revoke all on function public.customer_care_customer_send_reply_v1(uuid,text) from public,anon;

grant execute on function public.customer_care_staff_list_requests_v4(text,text,text,text,integer) to authenticated;
grant execute on function public.customer_care_staff_get_request_detail_v4(uuid) to authenticated;
grant execute on function public.customer_care_staff_update_request_status_v4(uuid,text) to authenticated;
grant execute on function public.customer_care_staff_get_conversation_v1(uuid) to authenticated;
grant execute on function public.customer_care_staff_add_internal_note_v1(uuid,text) to authenticated;
grant execute on function public.customer_care_staff_send_reply_v1(uuid,text) to authenticated;
grant execute on function public.customer_care_staff_assign_request_v1(uuid,uuid) to authenticated;

grant execute on function public.customer_care_staff_list_team_v1() to authenticated;
grant execute on function public.customer_care_staff_update_ticket_fields_v1(uuid,text,text) to authenticated;
grant execute on function public.customer_care_staff_escalate_ticket_v1(uuid,text) to authenticated;
grant execute on function public.customer_care_customer_get_conversation_v1(uuid) to authenticated;
grant execute on function public.customer_care_customer_send_reply_v1(uuid,text) to authenticated;

