-- Customer Care security hardening (phase 1.1).
-- Apply after 20261204100000_customer_care_staff_workspace.sql.
-- No customer/payment/order data is deleted or modified by this migration.

-- Extend the audit action allowlist for separately logged ticket-detail access.
alter table public.support_access_audit_logs
  drop constraint if exists support_access_audit_logs_action_check;

alter table public.support_access_audit_logs
  add constraint support_access_audit_logs_action_check
  check (action in (
    'list_requests',
    'view_request_detail',
    'update_request_status'
  ));

-- Disable the original broad-list/update RPCs for authenticated clients.
-- The hardened v2 RPCs below replace them.
revoke all on function public.customer_care_staff_list_requests() from public, anon, authenticated;
revoke all on function public.customer_care_staff_update_request_status(uuid, text) from public, anon, authenticated;

-- List only ticket metadata. Full complaint descriptions are returned only
-- by the separately audited detail RPC.
create or replace function public.customer_care_staff_list_requests_v2()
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
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1
    from public.support_staff_memberships m
    where m.user_id = v_actor and m.is_active = true
  ) then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, details)
  values (v_actor, 'list_requests', jsonb_build_object('source', 'staff_dashboard_v2'));

  return query
  select
    r.id,
    r.reference_number,
    r.full_name,
    case
      when r.email is null or position('@' in r.email) = 0 then 'Hidden'
      else left(r.email, 1) || '***@' || split_part(r.email, '@', 2)
    end,
    case
      when length(regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g')) < 4 then 'Hidden'
      else '***' || right(regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g'), 4)
    end,
    r.category,
    r.order_number,
    r.subject,
    r.status,
    r.created_at,
    r.updated_at
  from public.customer_support_requests r
  order by r.created_at desc
  limit 200;
end;
$$;

-- Reveal complaint text only on demand and record every detail access.
create or replace function public.customer_care_staff_get_request_detail_v2(p_request_id uuid)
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
  v_reference text;
  v_subject text;
  v_category text;
  v_description text;
  v_status text;
  v_created_at timestamptz;
begin
  if v_actor is null or not exists (
    select 1
    from public.support_staff_memberships m
    where m.user_id = v_actor and m.is_active = true
  ) then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  if p_request_id is null then
    raise exception 'Support request ID is required' using errcode = '22023';
  end if;

  select r.reference_number, r.subject, r.category, r.description, r.status, r.created_at
    into v_reference, v_subject, v_category, v_description, v_status, v_created_at
  from public.customer_support_requests r
  where r.id = p_request_id;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
  values (
    v_actor,
    'view_request_detail',
    p_request_id,
    jsonb_build_object('reference_number', v_reference)
  );

  return query
  select p_request_id, v_reference, v_subject, v_category, v_description, v_status, v_created_at;
end;
$$;

-- Enforce role-specific status authority on the database, not just the UI.
-- agent: Open / In Progress / Awaiting Customer Response
-- senior_agent: agent permissions plus Resolved
-- supervisor and support_admin: all allowed statuses, including Closed
create or replace function public.customer_care_staff_update_request_status_v2(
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
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  select m.role
    into v_role
  from public.support_staff_memberships m
  where m.user_id = v_actor and m.is_active = true;

  if not found then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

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

  select r.status
    into v_old_status
  from public.customer_support_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Support request not found' using errcode = 'P0002';
  end if;

  if v_old_status is distinct from p_status then
    update public.customer_support_requests
      set status = p_status, updated_at = pg_catalog.now()
    where id = p_request_id;

    insert into public.support_access_audit_logs(actor_user_id, action, request_id, details)
    values (
      v_actor,
      'update_request_status',
      p_request_id,
      jsonb_build_object(
        'old_status', v_old_status,
        'new_status', p_status,
        'staff_role', v_role
      )
    );
  end if;
end;
$$;

revoke all on function public.customer_care_staff_list_requests_v2() from public, anon;
revoke all on function public.customer_care_staff_get_request_detail_v2(uuid) from public, anon;
revoke all on function public.customer_care_staff_update_request_status_v2(uuid, text) from public, anon;

grant execute on function public.customer_care_staff_list_requests_v2() to authenticated;
grant execute on function public.customer_care_staff_get_request_detail_v2(uuid) to authenticated;
grant execute on function public.customer_care_staff_update_request_status_v2(uuid, text) to authenticated;
