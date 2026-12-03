-- SELBU MARKET: auditable inventory movements and safe seller product archiving.
-- Products are archived rather than hard-deleted so order snapshots and references survive.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid;

CREATE TABLE IF NOT EXISTS public.product_inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint REFERENCES public.products(id) ON DELETE SET NULL,
  seller_id uuid NOT NULL,
  actor_id uuid,
  product_name text NOT NULL,
  movement_type text NOT NULL CHECK (
    movement_type IN (
      'initial_stock',
      'stock_increase',
      'stock_decrease',
      'product_archived'
    )
  ),
  quantity_change integer NOT NULL,
  stock_before integer NOT NULL,
  stock_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_inventory_movements_seller_created_idx
  ON public.product_inventory_movements (seller_id, created_at DESC);

CREATE INDEX IF NOT EXISTS product_inventory_movements_product_created_idx
  ON public.product_inventory_movements (product_id, created_at DESC);

ALTER TABLE public.product_inventory_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sellers read own inventory movements"
  ON public.product_inventory_movements;

CREATE POLICY "Sellers read own inventory movements"
  ON public.product_inventory_movements
  FOR SELECT
  TO authenticated
  USING (seller_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.product_inventory_movements FROM anon, authenticated;
GRANT SELECT ON TABLE public.product_inventory_movements TO authenticated;

CREATE OR REPLACE FUNCTION public.record_product_inventory_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.stock, 0) > 0 THEN
      INSERT INTO public.product_inventory_movements (
        product_id, seller_id, actor_id, product_name, movement_type,
        quantity_change, stock_before, stock_after
      )
      VALUES (
        NEW.id, NEW.seller_id, auth.uid(), COALESCE(NEW.name, 'Bidhaa'),
        'initial_stock', NEW.stock, 0, NEW.stock
      );
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.stock IS DISTINCT FROM OLD.stock THEN
    INSERT INTO public.product_inventory_movements (
      product_id, seller_id, actor_id, product_name, movement_type,
      quantity_change, stock_before, stock_after
    )
    VALUES (
      NEW.id,
      NEW.seller_id,
      auth.uid(),
      COALESCE(NEW.name, OLD.name, 'Bidhaa'),
      CASE
        WHEN NEW.stock > OLD.stock THEN 'stock_increase'
        ELSE 'stock_decrease'
      END,
      NEW.stock - OLD.stock,
      OLD.stock,
      NEW.stock
    );
  END IF;

  IF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN
    INSERT INTO public.product_inventory_movements (
      product_id, seller_id, actor_id, product_name, movement_type,
      quantity_change, stock_before, stock_after
    )
    VALUES (
      NEW.id, NEW.seller_id, auth.uid(), COALESCE(NEW.name, OLD.name, 'Bidhaa'),
      'product_archived', 0, NEW.stock, NEW.stock
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_product_inventory_movement() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_product_inventory_movement() FROM anon;
REVOKE ALL ON FUNCTION public.record_product_inventory_movement() FROM authenticated;

DROP TRIGGER IF EXISTS products_inventory_movement_audit ON public.products;

CREATE TRIGGER products_inventory_movement_audit
AFTER INSERT OR UPDATE OF stock, archived_at
ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.record_product_inventory_movement();

CREATE OR REPLACE FUNCTION public.seller_archive_product(p_product_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_seller_id uuid;
  v_archived_at timestamptz;
  v_stock integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT p.seller_id, p.archived_at, p.stock
  INTO v_seller_id, v_archived_at, v_stock
  FROM public.products p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND OR v_seller_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Product not found or access denied';
  END IF;

  IF v_archived_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_archived', true,
      'product_id', p_product_id
    );
  END IF;

  UPDATE public.products
  SET archived_at = now(),
      archived_by = auth.uid(),
      is_active = false
  WHERE id = p_product_id
    AND seller_id = auth.uid()
    AND archived_at IS NULL;

  RETURN jsonb_build_object(
    'success', true,
    'already_archived', false,
    'product_id', p_product_id,
    'stock_at_archive', v_stock
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_archive_product(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.seller_archive_product(bigint) FROM anon;
GRANT EXECUTE ON FUNCTION public.seller_archive_product(bigint) TO authenticated;
