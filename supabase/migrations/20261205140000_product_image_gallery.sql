-- SELBU MARKET: seller product image gallery (additive; preserves legacy image_url).
-- The existing product-images bucket and its current upload limits remain unchanged.

CREATE TABLE IF NOT EXISTS public.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  media_type text NOT NULL DEFAULT 'image' CHECK (media_type = 'image'),
  media_url text NOT NULL CHECK (length(btrim(media_url)) > 0),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_media_unique_url UNIQUE (product_id, media_url)
);

CREATE INDEX IF NOT EXISTS product_media_product_order_idx
  ON public.product_media (product_id, sort_order, created_at);

ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_media FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_media TO anon, authenticated;
GRANT INSERT, DELETE ON public.product_media TO authenticated;

DROP POLICY IF EXISTS "SELBU product media visible for approved products or owner" ON public.product_media;
CREATE POLICY "SELBU product media visible for approved products or owner"
  ON public.product_media FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.products p
      WHERE p.id = product_media.product_id
        AND (
          p.seller_id = (SELECT auth.uid())
          OR (
            p.is_active = true
            AND p.status = 'active'
            AND p.moderation_status = 'approved'
            AND p.stock > 0
            AND p.archived_at IS NULL
          )
          OR public.selbu_is_marketplace_admin()
        )
    )
  );

DROP POLICY IF EXISTS "SELBU sellers add media only while own product is pending review" ON public.product_media;
CREATE POLICY "SELBU sellers add media to own approved account products"
  ON public.product_media FOR INSERT TO authenticated
  WITH CHECK (
    seller_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.products p
      JOIN public.seller_applications sa ON sa.user_id = p.seller_id
      WHERE p.id = product_media.product_id
        AND p.seller_id = (SELECT auth.uid())
        AND p.is_active = false
        AND p.status = 'pending'
        AND p.moderation_status = 'pending'
        AND sa.status = 'approved'
    )
  );

DROP POLICY IF EXISTS "SELBU sellers delete own product media" ON public.product_media;
CREATE POLICY "SELBU sellers delete own product media"
  ON public.product_media FOR DELETE TO authenticated
  USING (
    seller_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_media.product_id
        AND p.seller_id = (SELECT auth.uid())
    )
  );

COMMENT ON TABLE public.product_media IS
  'Additional product gallery images. The legacy products.image_url remains the primary image and backward-compatible fallback.';
