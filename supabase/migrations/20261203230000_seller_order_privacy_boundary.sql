-- SELBU MARKET: seller order summaries must never expose buyer delivery PII.
-- Buyers retain access to their own order rows. Sellers receive only a narrow,
-- purpose-limited summary through a SECURITY DEFINER RPC.

DO $$
DECLARE
  p record;
BEGIN
  -- Remove all existing row policies from orders so an older seller-side
  -- participant policy cannot continue exposing delivery_address/phone.
  FOR p IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'orders'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.orders', p.policyname);
  END LOOP;
END;
$$;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Buyers read only their own orders"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (buyer_id = (SELECT auth.uid()));

-- No authenticated client writes are granted by this migration.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.orders FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.seller_get_order_items_with_order_summary()
RETURNS TABLE (
  id uuid,
  order_id uuid,
  product_name text,
  quantity integer,
  seller_amount numeric,
  created_at timestamptz,
  status text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  tracking_number text,
  delivery_provider text,
  order_number text,
  order_status text,
  order_created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_applications sa
    WHERE sa.user_id = v_user_id
      AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Approved seller account required';
  END IF;

  RETURN QUERY
  SELECT
    oi.id,
    oi.order_id,
    oi.product_name,
    oi.quantity,
    oi.seller_amount,
    oi.created_at,
    oi.status,
    oi.shipped_at,
    oi.delivered_at,
    oi.tracking_number,
    oi.delivery_provider,
    o.order_number,
    o.status,
    o.created_at
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.seller_id = v_user_id
  ORDER BY oi.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_get_order_items_with_order_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_get_order_items_with_order_summary() TO authenticated;
