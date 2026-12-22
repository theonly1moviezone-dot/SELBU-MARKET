-- Account-scoped recently viewed products. Guests are deliberately not tracked.
CREATE TABLE IF NOT EXISTS public.buyer_recently_viewed_products (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT buyer_recently_viewed_products_pkey PRIMARY KEY (user_id, product_id)
);
CREATE INDEX IF NOT EXISTS buyer_recently_viewed_products_user_viewed_idx
  ON public.buyer_recently_viewed_products (user_id, viewed_at DESC);
ALTER TABLE public.buyer_recently_viewed_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyer_recently_viewed_products FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.buyer_recently_viewed_products FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.buyer_recently_viewed_products TO authenticated;
DROP POLICY IF EXISTS buyer_recently_viewed_select_own ON public.buyer_recently_viewed_products;
CREATE POLICY buyer_recently_viewed_select_own ON public.buyer_recently_viewed_products
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS buyer_recently_viewed_insert_visible_product ON public.buyer_recently_viewed_products;
CREATE POLICY buyer_recently_viewed_insert_visible_product ON public.buyer_recently_viewed_products
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id AND EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = product_id
        AND p.is_active IS TRUE AND p.status = 'active'
        AND p.moderation_status = 'approved' AND COALESCE(p.stock, 0) > 0
    )
  );
DROP POLICY IF EXISTS buyer_recently_viewed_update_visible_product ON public.buyer_recently_viewed_products;
CREATE POLICY buyer_recently_viewed_update_visible_product ON public.buyer_recently_viewed_products
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (
    auth.uid() = user_id AND EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = product_id
        AND p.is_active IS TRUE AND p.status = 'active'
        AND p.moderation_status = 'approved' AND COALESCE(p.stock, 0) > 0
    )
  );
DROP POLICY IF EXISTS buyer_recently_viewed_delete_own ON public.buyer_recently_viewed_products;
CREATE POLICY buyer_recently_viewed_delete_own ON public.buyer_recently_viewed_products
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Bound retained history per buyer to reduce unnecessary behavioral data.
CREATE OR REPLACE FUNCTION public.prune_buyer_recently_viewed_products_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  DELETE FROM public.buyer_recently_viewed_products h
  WHERE h.user_id = NEW.user_id
    AND h.product_id NOT IN (
      SELECT recent.product_id
      FROM public.buyer_recently_viewed_products recent
      WHERE recent.user_id = NEW.user_id
      ORDER BY recent.viewed_at DESC, recent.product_id DESC
      LIMIT 50
    );
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.prune_buyer_recently_viewed_products_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS buyer_recently_viewed_prune_after_write ON public.buyer_recently_viewed_products;
CREATE TRIGGER buyer_recently_viewed_prune_after_write
AFTER INSERT OR UPDATE OF viewed_at ON public.buyer_recently_viewed_products
FOR EACH ROW EXECUTE FUNCTION public.prune_buyer_recently_viewed_products_v1();
