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
