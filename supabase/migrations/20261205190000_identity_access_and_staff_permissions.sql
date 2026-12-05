-- SELBU MARKET: identity, account status, and controlled staff permissions.
-- Additive migration. Does not create or promote any super-admin automatically.
-- A trusted project owner must provision the first super-admin explicitly.

create table if not exists public.platform_account_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'active'
    check (status in ('active','suspended')),
  reason text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default pg_catalog.now(),
  constraint platform_account_access_reason_length
    check (reason is null or pg_catalog.char_length(reason) <= 1000)
);

create table if not exists public.platform_super_admins (
  user_id uuid primary key references auth.users(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  created_by uuid references auth.users(id) on delete set null
);

create table if not exists public.platform_staff_audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default pg_catalog.now()
);

alter table public.platform_account_access enable row level security;
alter table public.platform_super_admins enable row level security;
alter table public.platform_staff_audit_logs enable row level security;
revoke all on public.platform_account_access from public, anon, authenticated;
revoke all on public.platform_super_admins from public, anon, authenticated;
revoke all on public.platform_staff_audit_logs from public, anon, authenticated;

alter table public.support_staff_memberships
  add column if not exists department text not null default 'general',
  add column if not exists permissions jsonb not null default '{"actions":[]}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.support_staff_memberships'::regclass
      and conname = 'support_staff_memberships_department_check'
  ) then
    alter table public.support_staff_memberships
      add constraint support_staff_memberships_department_check
      check (department in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.support_staff_memberships'::regclass
      and conname = 'support_staff_memberships_permissions_object_check'
  ) then
    alter table public.support_staff_memberships
      add constraint support_staff_memberships_permissions_object_check
      check (pg_catalog.jsonb_typeof(permissions) = 'object');
  end if;
end;
$$;

-- Preserve the current role capabilities while moving them into explicit,
-- auditable permission data. Existing staff are not activated or promoted.
update public.support_staff_memberships
set permissions = jsonb_build_object('actions',
  case role
    when 'agent' then jsonb_build_array(
      'list_requests','view_request_detail','update_request_status','claim_request',
      'add_internal_note','send_customer_reply'
    )
    when 'senior_agent' then jsonb_build_array(
      'list_requests','view_request_detail','update_request_status','claim_request',
      'add_internal_note','send_customer_reply','escalate_ticket','update_ticket_fields'
    )
    when 'supervisor' then jsonb_build_array(
      'list_requests','view_request_detail','update_request_status','claim_request',
      'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
      'list_team','update_ticket_fields','lookup_order'
    )
    when 'support_admin' then jsonb_build_array(
      'list_requests','view_request_detail','update_request_status','claim_request',
      'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
      'list_team','update_ticket_fields','lookup_order'
    )
    else jsonb_build_array()
  end
)
where permissions = '{"actions":[]}'::jsonb;

create or replace function public.platform_my_account_status_v1()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select a.status from public.platform_account_access a where a.user_id = auth.uid()),
    'active'
  );
$$;

create or replace function public.platform_is_current_user_super_admin_v1()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_super_admins a where a.user_id = auth.uid()
  );
$$;

create or replace function public.platform_admin_list_staff_v1()
returns table (
  user_id uuid,
  email text,
  display_name text,
  role text,
  department text,
  permissions jsonb,
  is_active boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;

  insert into public.platform_staff_audit_logs(actor_user_id,action,details)
  values(auth.uid(),'list_staff',jsonb_build_object('source','admin_staff_management'));

  return query
  select m.user_id,u.email,
    coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),'Staff')::text,
    m.role,m.department,m.permissions,m.is_active,m.created_at,m.updated_at
  from public.support_staff_memberships m
  join auth.users u on u.id = m.user_id
  order by m.is_active desc,m.role,m.created_at desc;
end;
$$;

create or replace function public.platform_admin_set_staff_v1(
  p_user_id uuid,
  p_role text,
  p_department text,
  p_permissions jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_permissions jsonb;
  v_allowed_actions text[] := array[
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
    'list_team','update_ticket_fields','lookup_order'
  ];
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  if p_user_id is null or p_role not in ('agent','senior_agent','supervisor','support_admin') then
    raise exception 'Valid user and staff role are required' using errcode = '22023';
  end if;
  if p_department not in ('general','orders','payments','delivery','refunds','seller_support','account_security','technical') then
    raise exception 'Invalid staff department' using errcode = '22023';
  end if;

  v_permissions := coalesce(p_permissions,
    jsonb_build_object('actions',
      case p_role
        when 'agent' then jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','add_internal_note','send_customer_reply')
        when 'senior_agent' then jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','add_internal_note','send_customer_reply','escalate_ticket','update_ticket_fields')
        else jsonb_build_array('list_requests','view_request_detail','update_request_status','claim_request','assign_ticket','add_internal_note','send_customer_reply','escalate_ticket','list_team','update_ticket_fields','lookup_order')
      end
    )
  );

  if jsonb_typeof(v_permissions) <> 'object'
     or jsonb_typeof(v_permissions->'actions') <> 'array'
     or exists (
       select 1 from jsonb_array_elements_text(v_permissions->'actions') as item(action)
       where not (item.action = any(v_allowed_actions))
     ) then
    raise exception 'Invalid staff permissions payload' using errcode = '22023';
  end if;

  insert into public.support_staff_memberships(user_id,role,is_active,department,permissions)
  values(p_user_id,p_role,true,p_department,v_permissions)
  on conflict(user_id) do update
    set role = excluded.role,
        is_active = true,
        department = excluded.department,
        permissions = excluded.permissions,
        updated_at = pg_catalog.now();

  insert into public.platform_staff_audit_logs(actor_user_id,target_user_id,action,details)
  values(auth.uid(),p_user_id,'upsert_staff_membership',
    jsonb_build_object('role',p_role,'department',p_department,'permissions',v_permissions));
end;
$$;

create or replace function public.platform_admin_revoke_staff_v1(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'Staff user ID is required' using errcode = '22023';
  end if;

  update public.support_staff_memberships
  set is_active = false, updated_at = pg_catalog.now()
  where user_id = p_user_id;

  insert into public.platform_staff_audit_logs(actor_user_id,target_user_id,action,details)
  values(auth.uid(),p_user_id,'revoke_staff_membership','{}'::jsonb);
end;
$$;

create or replace function public.platform_admin_set_account_status_v1(
  p_user_id uuid,
  p_status text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.platform_is_current_user_super_admin_v1() then
    raise exception 'Platform super-admin access required' using errcode = '42501';
  end if;
  if p_user_id is null or p_status not in ('active','suspended') then
    raise exception 'Valid account and status are required' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() and p_status = 'suspended' then
    raise exception 'A super-admin cannot suspend their own account' using errcode = '42501';
  end if;
  if p_reason is not null and pg_catalog.char_length(p_reason) > 1000 then
    raise exception 'Reason is too long' using errcode = '22023';
  end if;

  insert into public.platform_account_access(user_id,status,reason,updated_by)
  values(p_user_id,p_status,nullif(pg_catalog.btrim(p_reason),''),auth.uid())
  on conflict(user_id) do update
    set status = excluded.status, reason = excluded.reason,
        updated_by = excluded.updated_by, updated_at = pg_catalog.now();

  insert into public.platform_staff_audit_logs(actor_user_id,target_user_id,action,details)
  values(auth.uid(),p_user_id,'set_account_status',
    jsonb_build_object('status',p_status,'reason',p_reason));
end;
$$;

revoke all on function public.platform_my_account_status_v1() from public,anon;
revoke all on function public.platform_is_current_user_super_admin_v1() from public,anon;
revoke all on function public.platform_admin_list_staff_v1() from public,anon;
revoke all on function public.platform_admin_set_staff_v1(uuid,text,text,jsonb) from public,anon;
revoke all on function public.platform_admin_revoke_staff_v1(uuid) from public,anon;
revoke all on function public.platform_admin_set_account_status_v1(uuid,text,text) from public,anon;

grant execute on function public.platform_my_account_status_v1() to authenticated;
grant execute on function public.platform_is_current_user_super_admin_v1() to authenticated;
grant execute on function public.platform_admin_list_staff_v1() to authenticated;
grant execute on function public.platform_admin_set_staff_v1(uuid,text,text,jsonb) to authenticated;
grant execute on function public.platform_admin_revoke_staff_v1(uuid) to authenticated;
grant execute on function public.platform_admin_set_account_status_v1(uuid,text,text) to authenticated;

-- Permission checks are now enforced inside the same MFA-protected guard used
-- by Customer Care RPCs. Role checks in individual RPCs remain as extra limits.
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
  v_permissions jsonb;
  v_recent_count bigint;
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA_REQUIRED: staff must complete MFA before accessing Customer Care'
      using errcode = '42501';
  end if;

  select m.role,m.permissions into v_role,v_permissions
  from public.support_staff_memberships m
  where m.user_id = v_actor and m.is_active = true;
  if not found then
    raise exception 'Active Customer Care staff membership required' using errcode = '42501';
  end if;

  if p_action not in (
    'list_requests','view_request_detail','update_request_status','claim_request',
    'assign_ticket','add_internal_note','send_customer_reply','escalate_ticket',
    'list_team','update_ticket_fields','lookup_order'
  ) or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid Customer Care access policy' using errcode = '22023';
  end if;

  if not coalesce(v_permissions->'actions' ? p_action,false) then
    raise exception 'Your staff permissions do not allow this action' using errcode = '42501';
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

revoke all on function public.customer_care_assert_staff_access(text,integer,integer)
  from public,anon,authenticated;

-- Only the service/database owner can provision the first super-admin row.
-- No authenticated user can grant themselves platform or staff privileges.
