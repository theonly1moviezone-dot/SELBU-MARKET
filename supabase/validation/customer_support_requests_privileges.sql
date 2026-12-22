-- Run only against a disposable database after baseline + active migrations.
-- These assertions validate effective ACLs, not row-level behavior.
DO $$
DECLARE v_table regclass := 'public.customer_support_requests'::regclass;
        v_role text; v_privilege text;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    FOREACH v_privilege IN ARRAY ARRAY['UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
      IF pg_catalog.has_table_privilege(v_role,v_table,v_privilege) THEN
        RAISE EXCEPTION 'Unexpected % privilege for %',v_privilege,v_role;
      END IF;
    END LOOP;
  END LOOP;
  IF pg_catalog.has_table_privilege('anon',v_table,'SELECT')
     OR pg_catalog.has_table_privilege('anon',v_table,'INSERT') THEN
    RAISE EXCEPTION 'anon must have no direct support table access';
  END IF;
  IF NOT pg_catalog.has_table_privilege('authenticated',v_table,'SELECT')
     OR NOT pg_catalog.has_table_privilege('authenticated',v_table,'INSERT') THEN
    RAISE EXCEPTION 'authenticated must retain SELECT and INSERT';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c
    WHERE c.oid=v_table AND c.relrowsecurity AND NOT c.relforcerowsecurity) THEN
    RAISE EXCEPTION 'Unexpected RLS/FORCE RLS contract; review test';
  END IF;
END;
$$;
