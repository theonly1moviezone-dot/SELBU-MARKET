-- SELBU MARKET IAM follow-up: close legacy Customer Care RPC and suspension bypasses.
-- DEPENDENCY: 20261205190000_identity_access_and_staff_permissions.sql
-- Additive security migration. Does not change account roles or customer data.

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
  v_account_status text;
begin
  if v_actor is null then
    raise exception 'Customer Care staff access required' using errcode = '42501';
  end if;

  select a.status into v_account_status
  from public.platform_account_access a
  where a.user_id = v_actor;
  if v_account_status = 'suspended' then
    raise exception 'ACCOUNT_SUSPENDED: this account cannot access staff operations'
      using errcode = '42501';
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

-- These earlier RPCs check only membership and do not enforce the newer MFA,
-- permission, assignment-scope, or suspension rules. The dashboard uses v4.
-- Revoke browser execution so clients cannot bypass the hardened RPC family.
revoke all on function public.customer_care_staff_list_requests_v2() from public, anon, authenticated;
revoke all on function public.customer_care_staff_get_request_detail_v2(uuid) from public, anon, authenticated;
revoke all on function public.customer_care_staff_update_request_status_v2(uuid, text) from public, anon, authenticated;

-- Keep the internal assertion helper callable only by SECURITY DEFINER RPC owners.
revoke all on function public.customer_care_assert_staff_access(text, integer, integer)
  from public, anon, authenticated;
