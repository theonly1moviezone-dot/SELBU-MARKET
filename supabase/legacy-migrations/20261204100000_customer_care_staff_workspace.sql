-- Controlled Customer Care staff workspace. Review live schema before applying.
create table if not exists public.support_staff_memberships (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('agent','senior_agent','supervisor','support_admin')),
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.support_staff_memberships enable row level security;
revoke all on public.support_staff_memberships from anon, authenticated;
grant select on public.support_staff_memberships to authenticated;
drop policy if exists "Staff can read own membership" on public.support_staff_memberships;
create policy "Staff can read own membership" on public.support_staff_memberships
 for select to authenticated using (user_id = auth.uid());

create table if not exists public.support_access_audit_logs (
 id bigint generated always as identity primary key,
 actor_user_id uuid not null references auth.users(id) on delete restrict,
 action text not null check (action in ('list_requests','update_request_status')),
 request_id uuid references public.customer_support_requests(id) on delete set null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
alter table public.support_access_audit_logs enable row level security;
revoke all on public.support_access_audit_logs from anon, authenticated;

create or replace function public.customer_care_staff_list_requests()
returns table (
 id uuid, reference_number text, full_name text, email_masked text, phone_masked text,
 category text, order_number text, subject text, description text, status text,
 created_at timestamptz, updated_at timestamptz
)
language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
 if v_actor is null or not exists (
  select 1 from public.support_staff_memberships m where m.user_id=v_actor and m.is_active=true
 ) then raise exception 'Customer Care staff access required' using errcode='42501'; end if;
 insert into public.support_access_audit_logs(actor_user_id,action,details)
 values(v_actor,'list_requests',jsonb_build_object('source','staff_dashboard'));
 return query
 select r.id,r.reference_number,r.full_name,
  case when r.email is null or position('@' in r.email)=0 then 'Hidden'
       else left(r.email,1)||'***@'||split_part(r.email,'@',2) end,
  case when length(regexp_replace(coalesce(r.phone,''),'\D','','g'))<4 then 'Hidden'
       else '***'||right(regexp_replace(r.phone,'\D','','g'),4) end,
  r.category,r.order_number,r.subject,r.description,r.status,r.created_at,r.updated_at
 from public.customer_support_requests r order by r.created_at desc limit 200;
end;
$$;

create or replace function public.customer_care_staff_update_request_status(p_request_id uuid,p_status text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid := auth.uid();
begin
 if v_actor is null or not exists (
  select 1 from public.support_staff_memberships m where m.user_id=v_actor and m.is_active=true
 ) then raise exception 'Customer Care staff access required' using errcode='42501'; end if;
 if p_status not in ('Open','In Progress','Awaiting Customer Response','Resolved','Closed') then
  raise exception 'Invalid support request status' using errcode='22023';
 end if;
 update public.customer_support_requests set status=p_status,updated_at=now() where id=p_request_id;
 if not found then raise exception 'Support request not found' using errcode='P0002'; end if;
 insert into public.support_access_audit_logs(actor_user_id,action,request_id,details)
 values(v_actor,'update_request_status',p_request_id,jsonb_build_object('new_status',p_status));
end;
$$;
revoke all on function public.customer_care_staff_list_requests() from public,anon;
revoke all on function public.customer_care_staff_update_request_status(uuid,text) from public,anon;
grant execute on function public.customer_care_staff_list_requests() to authenticated;
grant execute on function public.customer_care_staff_update_request_status(uuid,text) to authenticated;
