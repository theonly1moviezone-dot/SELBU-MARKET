-- Phase 5A.2: remove client table privileges that are not part of the
-- customer-facing Support contract. Staff mutations remain behind the
-- separately authorized SECURITY DEFINER Customer Care RPCs.
REVOKE ALL PRIVILEGES ON TABLE public.customer_support_requests FROM PUBLIC, anon, authenticated;
ALTER TABLE public.customer_support_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_support_requests FORCE ROW LEVEL SECURITY;
DO $$
DECLARE v_column record;
BEGIN
  FOR v_column IN SELECT a.attname FROM pg_catalog.pg_attribute a
    WHERE a.attrelid='public.customer_support_requests'::regclass
      AND a.attnum>0 AND NOT a.attisdropped
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES (%I) ON TABLE public.customer_support_requests FROM PUBLIC, anon, authenticated',v_column.attname);
  END LOOP;
END;
$$;
-- Anonymous users have no direct table access. Authenticated customers retain
-- SELECT (existing own-request/staff RLS policy) and INSERT (requester policy).
GRANT SELECT, INSERT ON TABLE public.customer_support_requests TO authenticated;
-- No client UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER. Staff mutations use
-- separately authorized SECURITY DEFINER RPCs; service_role/postgres unchanged.
