-- Keep the authenticated cart in sync while the same account is open
-- on multiple devices. RLS remains the authorization boundary.
ALTER TABLE public.user_cart_items REPLICA IDENTITY FULL;

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication
    WHERE pubname = 'supabase_realtime'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'user_cart_items'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.user_cart_items';
  END IF;
END;
$migration$;
