-- Allow the existing, separately permission-gated senior-staff contact reveal
-- operation through the shared Customer Care access guard.
-- This does not grant the action to staff by default: each membership must
-- explicitly include reveal_order_contacts in permissions.actions, and the
-- reveal RPC still enforces senior_agent/supervisor/support_admin plus ticket
-- scope for senior agents. MFA and rate limiting remain mandatory.

CREATE OR REPLACE FUNCTION public.customer_care_assert_staff_access(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_permissions jsonb;
  v_recent_count bigint;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Customer Care staff access required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' THEN
    RAISE EXCEPTION 'MFA_REQUIRED: staff must complete MFA before accessing Customer Care'
      USING ERRCODE = '42501';
  END IF;

  SELECT m.role, m.permissions
  INTO v_role, v_permissions
  FROM public.support_staff_memberships m
  WHERE m.user_id = v_actor AND m.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active Customer Care staff membership required' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN (
    'list_requests',
    'view_request_detail',
    'update_request_status',
    'claim_request',
    'assign_ticket',
    'add_internal_note',
    'send_customer_reply',
    'escalate_ticket',
    'list_team',
    'update_ticket_fields',
    'lookup_order',
    'reveal_order_contacts'
  ) OR p_limit < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid Customer Care access policy' USING ERRCODE = '22023';
  END IF;

  IF NOT COALESCE(v_permissions -> 'actions' ? p_action, false) THEN
    RAISE EXCEPTION 'Your staff permissions do not allow this action' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_actor::text),
    pg_catalog.hashtext(p_action)
  );

  SELECT count(*)
  INTO v_recent_count
  FROM public.support_access_audit_logs l
  WHERE l.actor_user_id = v_actor
    AND l.action = p_action
    AND l.created_at >= pg_catalog.now()
      - pg_catalog.make_interval(secs => p_window_seconds);

  IF v_recent_count >= p_limit THEN
    RAISE EXCEPTION 'RATE_LIMITED: too many Customer Care actions; wait and retry'
      USING ERRCODE = 'P4290';
  END IF;

  RETURN v_role;
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_care_assert_staff_access(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.customer_care_assert_staff_access(text, integer, integer)
  TO service_role;
