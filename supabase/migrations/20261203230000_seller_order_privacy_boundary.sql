-- SELBU MARKET: seller order summaries must never expose buyer delivery PII.
-- Buyers retain access to their own order rows. Sellers receive only a narrow,
-- purpose-limited summary through a SECURITY DEFINER RPC.

-- Remove only the seller participant policy. Preserve the existing buyer
-- policy and any unrelated policies (for example, future admin read policies).
DROP POLICY IF EXISTS "Sellers view own orders" ON public.orders;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- The buyer policy already exists in the inspected production schema. Create
-- the narrow equivalent only when deploying to a schema where it is absent.
DO $policy$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'orders'
      AND policyname = 'Buyers view their own orders'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'orders'
      AND policyname = 'Buyers read only their own orders'
  ) THEN
    CREATE POLICY "Buyers read only their own orders"
      ON public.orders
      FOR SELECT
      TO authenticated
      USING (buyer_id = (SELECT auth.uid()));
  END IF;
END;
$policy$;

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

-- A seller may access only the delivery details needed for their own paid,
-- actively fulfilled line. Every access is recorded; no buyer email/profile is returned.
CREATE TABLE IF NOT EXISTS public.seller_delivery_data_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  buyer_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  accessed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seller_delivery_access_seller_created_idx
  ON public.seller_delivery_data_access_logs (seller_id, accessed_at DESC);
ALTER TABLE public.seller_delivery_data_access_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seller_delivery_data_access_logs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.seller_get_order_fulfillment_details(
  p_order_item_id uuid
)
RETURNS TABLE (
  delivery_address text,
  delivery_phone text,
  access_logged_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_item record;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = v_user_id AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Approved seller account required';
  END IF;

  SELECT
    oi.id,
    oi.order_id,
    oi.seller_id,
    oi.status AS item_status,
    o.buyer_id,
    o.status AS order_status,
    o.delivery_address,
    o.delivery_phone
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
    AND oi.seller_id = v_user_id
  FOR UPDATE OF oi;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order item not found or not owned by this seller.';
  END IF;

  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped')
     OR v_item.item_status NOT IN ('pending', 'processing', 'shipped') THEN
    RAISE EXCEPTION 'Delivery details are available only during active fulfillment of a verified paid order.';
  END IF;

  IF to_regclass('public.order_item_refund_requests') IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.order_item_refund_requests rr
       WHERE rr.order_item_id = p_order_item_id
         AND rr.request_status IN ('countdown_active', 'return_review_required', 'mobile_money_pending_provider')
     ) THEN
    RAISE EXCEPTION 'Delivery details are temporarily restricted while this item has an active refund or return review.';
  END IF;

  INSERT INTO public.seller_delivery_data_access_logs (
    order_item_id, order_id, seller_id, buyer_id
  )
  VALUES (
    v_item.id, v_item.order_id, v_user_id, v_item.buyer_id
  );

  RETURN QUERY
  SELECT
    v_item.delivery_address::text,
    v_item.delivery_phone::text,
    now();
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_get_order_fulfillment_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_get_order_fulfillment_details(uuid) TO authenticated;
