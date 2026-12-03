-- SELBU MARKET: safe, event-driven fulfillment lifecycle.
-- This migration does NOT mark orders paid and does NOT transfer money.
-- A verified payment-provider webhook is still required before an order can become paid.

CREATE TABLE IF NOT EXISTS public.seller_payout_eligibility (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  gross_amount numeric(14,2) NOT NULL CHECK (gross_amount >= 0),
  commission_amount numeric(14,2) NOT NULL CHECK (commission_amount >= 0),
  net_amount numeric(14,2) NOT NULL CHECK (net_amount >= 0),
  eligibility_status text NOT NULL DEFAULT 'awaiting_financial_review'
    CHECK (eligibility_status IN ('awaiting_financial_review')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seller_payout_eligibility_seller_created_idx
  ON public.seller_payout_eligibility (seller_id, created_at DESC);

ALTER TABLE public.seller_payout_eligibility ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sellers view own payout eligibility"
  ON public.seller_payout_eligibility;

CREATE POLICY "Sellers view own payout eligibility"
  ON public.seller_payout_eligibility
  FOR SELECT
  TO authenticated
  USING (seller_id = auth.uid());

REVOKE ALL ON TABLE public.seller_payout_eligibility FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.seller_payout_eligibility FROM authenticated;
GRANT SELECT ON TABLE public.seller_payout_eligibility TO authenticated;

-- Buyer receipt is the only event that completes delivery.
-- The parent order becomes delivered only when every line is resolved and
-- at least one line is delivered. Cancelled/refunded lines do not block it.
CREATE OR REPLACE FUNCTION public.buyer_confirm_order_item_delivery(
  p_order_item_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_item record;
  v_user_id uuid;
  v_total_items integer;
  v_resolved_items integer;
  v_delivered_items integer;
  v_parent_status text;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  -- Lock both item and parent order to serialize duplicate confirmations
  -- and concurrent confirmations for different sellers in one order.
  SELECT
    oi.id,
    oi.order_id,
    oi.seller_id,
    oi.product_name,
    oi.status,
    oi.gross_amount,
    oi.commission_amount,
    oi.seller_amount,
    o.status AS order_status,
    o.buyer_id
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
    AND o.buyer_id = v_user_id
  FOR UPDATE OF oi, o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oda hii haijapatikana au huna ruhusa ya kuithibitisha.';
  END IF;

  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped') THEN
    RAISE EXCEPTION 'Oda lazima iwe imelipiwa kabla ya kuthibitisha kupokea bidhaa.';
  END IF;

  IF v_item.status <> 'shipped' THEN
    RAISE EXCEPTION 'Bidhaa lazima iwe imesafirishwa kabla ya kuthibitisha kupokelewa.';
  END IF;

  UPDATE public.order_items
  SET status = 'delivered',
      delivered_at = now()
  WHERE id = p_order_item_id
    AND status = 'shipped';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Uthibitisho wa kupokea bidhaa tayari umefanyika au bidhaa haipo kwenye hatua sahihi.';
  END IF;

  INSERT INTO public.order_status_history (
    order_item_id, old_status, new_status, changed_by, note
  )
  VALUES (
    p_order_item_id,
    'shipped',
    'delivered',
    v_user_id,
    'Mnunuzi amethibitisha kupokea bidhaa. Mfumo umerekodi uthibitisho huu.'
  );

  -- Create a non-transfer payout eligibility record. It deliberately remains
  -- under financial review because provider settlement, disputes and refund
  -- controls are not yet integrated. This is NOT a payout or money transfer.
  INSERT INTO public.seller_payout_eligibility (
    order_id,
    order_item_id,
    seller_id,
    gross_amount,
    commission_amount,
    net_amount,
    eligibility_status
  )
  VALUES (
    v_item.order_id,
    v_item.id,
    v_item.seller_id,
    COALESCE(v_item.gross_amount, v_item.seller_amount, 0),
    COALESCE(v_item.commission_amount, 0),
    COALESCE(v_item.seller_amount, 0),
    'awaiting_financial_review'
  )
  ON CONFLICT (order_item_id) DO NOTHING;

  -- Notify seller and buyer of the genuine receipt-confirmation event.
  INSERT INTO public.notifications (
    user_id, order_id, order_item_id, title, message, type
  )
  VALUES
  (
    v_item.seller_id,
    v_item.order_id,
    v_item.id,
    'Mnunuzi amethibitisha kupokea bidhaa',
    'Mnunuzi amethibitisha kupokea bidhaa: ' || v_item.product_name ||
      '. Mapato yanasubiri ukaguzi wa kifedha na usanidi wa payout.',
    'order_update'
  ),
  (
    v_user_id,
    v_item.order_id,
    v_item.id,
    'Uthibitisho wa kupokea umehifadhiwa',
    'Umefanikiwa kuthibitisha kupokea bidhaa: ' || v_item.product_name,
    'order_update'
  );

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (
      WHERE status IN ('delivered', 'cancelled', 'refunded')
    )::integer,
    COUNT(*) FILTER (WHERE status = 'delivered')::integer
  INTO v_total_items, v_resolved_items, v_delivered_items
  FROM public.order_items
  WHERE order_id = v_item.order_id;

  IF v_total_items > 0
     AND v_resolved_items = v_total_items
     AND v_delivered_items > 0 THEN
    UPDATE public.orders
    SET status = 'delivered',
        updated_at = now()
    WHERE id = v_item.order_id
      AND status IN ('paid', 'processing', 'shipped');
    v_parent_status := 'delivered';
  ELSE
    SELECT status INTO v_parent_status
    FROM public.orders
    WHERE id = v_item.order_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_item.order_id,
    'order_item_id', v_item.id,
    'item_status', 'delivered',
    'order_status', v_parent_status,
    'payout_eligibility', 'awaiting_financial_review',
    'payout_executed', false
  );
END;
$function$;

-- The seller's existing "pending -> processing" action is the approval of
-- that seller's paid line. Shipping remains a separate action requiring
-- tracking/provider details. Parent status is aggregated across all sellers.
CREATE OR REPLACE FUNCTION public.seller_update_order_item_status(
  p_order_item_id uuid,
  p_new_status text,
  p_tracking_number text DEFAULT NULL::text,
  p_delivery_provider text DEFAULT NULL::text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_item record;
  v_user_id uuid;
  v_application_status text;
  v_old_status text;
  v_active_items integer;
  v_started_items integer;
  v_shipped_items integer;
  v_parent_status text;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  IF p_new_status NOT IN ('processing', 'shipped') THEN
    RAISE EXCEPTION 'Status uliyochagua hairuhusiwi.';
  END IF;

  SELECT status
  INTO v_application_status
  FROM public.seller_applications
  WHERE user_id = v_user_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_application_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Akaunti yako ya muuzaji haijaidhinishwa.';
  END IF;

  SELECT
    oi.id,
    oi.order_id,
    oi.seller_id,
    oi.status,
    oi.product_name,
    o.buyer_id,
    o.status AS order_status
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
  FOR UPDATE OF oi, o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bidhaa ya oda haijapatikana.';
  END IF;

  IF v_item.seller_id <> v_user_id THEN
    RAISE EXCEPTION 'Huna ruhusa ya kubadilisha bidhaa hii.';
  END IF;

  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped') THEN
    RAISE EXCEPTION 'Oda lazima iwe imelipiwa na haijakamilika kabla ya kuendelea.';
  END IF;

  IF p_new_status = 'processing' AND v_item.status <> 'pending' THEN
    RAISE EXCEPTION 'Bidhaa hii haiwezi kuidhinishwa katika hatua yake ya sasa.';
  END IF;

  IF p_new_status = 'shipped' AND v_item.status <> 'processing' THEN
    RAISE EXCEPTION 'Bidhaa lazima iwe imeidhinishwa na kuandaliwa kabla ya kusafirishwa.';
  END IF;

  IF p_new_status = 'shipped'
     AND (
       NULLIF(trim(p_tracking_number), '') IS NULL
       OR NULLIF(trim(p_delivery_provider), '') IS NULL
     ) THEN
    RAISE EXCEPTION 'Weka tracking number na jina la kampuni ya delivery.';
  END IF;

  v_old_status := v_item.status;

  UPDATE public.order_items
  SET
    status = p_new_status,
    shipped_at = CASE
      WHEN p_new_status = 'shipped' THEN now()
      ELSE shipped_at
    END,
    tracking_number = CASE
      WHEN p_new_status = 'shipped'
      THEN NULLIF(trim(p_tracking_number), '')
      ELSE tracking_number
    END,
    delivery_provider = CASE
      WHEN p_new_status = 'shipped'
      THEN NULLIF(trim(p_delivery_provider), '')
      ELSE delivery_provider
    END
  WHERE id = p_order_item_id
    AND status = v_old_status;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hali ya bidhaa imebadilika. Tafadhali pakia upya oda.';
  END IF;

  INSERT INTO public.order_status_history (
    order_item_id, old_status, new_status, changed_by, note
  )
  VALUES (
    p_order_item_id,
    v_old_status,
    p_new_status,
    v_user_id,
    COALESCE(
      NULLIF(trim(p_note), ''),
      CASE
        WHEN p_new_status = 'processing'
          THEN 'Muuzaji ameidhinisha oda iliyolipiwa na kuanza maandalizi.'
        ELSE 'Muuzaji amerekodi usafirishaji na taarifa za ufuatiliaji.'
      END
    )
  );

  -- Aggregate parent progress without allowing one seller's approval to
  -- approve another seller's item.
  SELECT
    COUNT(*) FILTER (
      WHERE status NOT IN ('cancelled', 'refunded')
    )::integer,
    COUNT(*) FILTER (
      WHERE status IN ('processing', 'shipped', 'delivered')
    )::integer,
    COUNT(*) FILTER (
      WHERE status IN ('shipped', 'delivered')
    )::integer
  INTO v_active_items, v_started_items, v_shipped_items
  FROM public.order_items
  WHERE order_id = v_item.order_id;

  v_parent_status := 'paid';

  IF v_active_items > 0 AND v_shipped_items = v_active_items THEN
    v_parent_status := 'shipped';
  ELSIF v_started_items > 0 THEN
    v_parent_status := 'processing';
  END IF;

  UPDATE public.orders
  SET status = v_parent_status,
      updated_at = now()
  WHERE id = v_item.order_id
    AND status IN ('paid', 'processing', 'shipped');

  IF v_item.buyer_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, order_id, order_item_id, title, message, type
    )
    VALUES (
      v_item.buyer_id,
      v_item.order_id,
      p_order_item_id,
      CASE
        WHEN p_new_status = 'processing'
          THEN 'Muuzaji ameidhinisha oda yako'
        ELSE 'Bidhaa yako imesafirishwa'
      END,
      CASE
        WHEN p_new_status = 'processing'
          THEN 'Muuzaji ameidhinisha oda iliyolipiwa na ameanza kuandaa: ' || v_item.product_name
        ELSE 'Bidhaa yako imesafirishwa: ' || v_item.product_name ||
          '. Tracking: ' || trim(p_tracking_number)
      END,
      'order_update'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_item.order_id,
    'order_item_id', p_order_item_id,
    'old_status', v_old_status,
    'new_status', p_new_status,
    'order_status', v_parent_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.buyer_confirm_order_item_delivery(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_confirm_order_item_delivery(uuid)
  TO authenticated;

REVOKE ALL ON FUNCTION public.seller_update_order_item_status(uuid, text, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_update_order_item_status(uuid, text, text, text, text)
  TO authenticated;
