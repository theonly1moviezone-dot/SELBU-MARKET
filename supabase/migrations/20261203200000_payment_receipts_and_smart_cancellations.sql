-- SELBU MARKET: verified receipts and buyer-first cancellation workflow.
-- No payment provider is assumed. Only a trusted service-role webhook/adapter may
-- record verified payments or refunds. Browser clients cannot create financial records.

CREATE TABLE IF NOT EXISTS public.marketplace_payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider_name text NOT NULL CHECK (length(trim(provider_name)) BETWEEN 2 AND 120),
  payment_method text NOT NULL CHECK (length(trim(payment_method)) BETWEEN 2 AND 80),
  provider_transaction_reference text NOT NULL UNIQUE,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'TZS' CHECK (currency = 'TZS'),
  payment_status text NOT NULL DEFAULT 'successful' CHECK (payment_status IN ('successful')),
  verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS marketplace_payment_transactions_buyer_created_idx
  ON public.marketplace_payment_transactions (buyer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.marketplace_payment_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  payment_transaction_id uuid NOT NULL UNIQUE
    REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  buyer_name text,
  buyer_email text,
  buyer_phone_masked text,
  order_number text NOT NULL,
  provider_name text NOT NULL,
  payment_method text NOT NULL,
  provider_transaction_reference text NOT NULL,
  amount_paid numeric(14,2) NOT NULL CHECK (amount_paid > 0),
  currency text NOT NULL DEFAULT 'TZS' CHECK (currency = 'TZS'),
  paid_at timestamptz NOT NULL,
  items_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  generated_at timestamptz NOT NULL DEFAULT now(),
  verification_statement text NOT NULL DEFAULT
    'This receipt confirms that SELBU MARKET has verified the payment associated with this order.'
);

CREATE INDEX IF NOT EXISTS marketplace_payment_receipts_buyer_generated_idx
  ON public.marketplace_payment_receipts (buyer_id, generated_at DESC);

CREATE TABLE IF NOT EXISTS public.marketplace_refund_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_transaction_id uuid NOT NULL
    REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider_name text NOT NULL,
  provider_refund_reference text NOT NULL UNIQUE,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'TZS' CHECK (currency = 'TZS'),
  refund_status text NOT NULL DEFAULT 'successful' CHECK (refund_status IN ('successful')),
  verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS marketplace_refund_transactions_buyer_created_idx
  ON public.marketplace_refund_transactions (buyer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_cancellation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_reference text NOT NULL UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reason_code text NOT NULL CHECK (reason_code IN (
    'changed_mind', 'wrong_order', 'seller_delivery_delay',
    'product_seller_issue', 'payment_pricing_problem', 'other'
  )),
  explanation text NOT NULL CHECK (char_length(trim(explanation)) BETWEEN 10 AND 1000),
  order_stage text NOT NULL CHECK (order_stage IN (
    'paid_not_started', 'seller_preparing', 'in_transit', 'delivered'
  )),
  request_status text NOT NULL CHECK (request_status IN (
    'auto_approved_refund_pending', 'under_review', 'return_refund_required',
    'approved_refund_pending', 'rejected_with_reason', 'refund_processing', 'refunded'
  )),
  decision_reason text NOT NULL,
  refund_amount_under_review numeric(14,2),
  seller_response text,
  seller_responded_at timestamptz,
  admin_response text,
  decided_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS order_cancellation_one_open_request_idx
  ON public.order_cancellation_requests(order_id)
  WHERE request_status IN (
    'auto_approved_refund_pending', 'under_review', 'return_refund_required',
    'approved_refund_pending', 'refund_processing'
  );

CREATE INDEX IF NOT EXISTS order_cancellation_buyer_created_idx
  ON public.order_cancellation_requests(buyer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_cancellation_request_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.order_cancellation_requests(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  old_status text,
  new_status text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketplace_payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_refund_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_cancellation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_cancellation_request_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Buyers read own payment transactions" ON public.marketplace_payment_transactions;
CREATE POLICY "Buyers read own payment transactions"
  ON public.marketplace_payment_transactions FOR SELECT TO authenticated
  USING (buyer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Buyers read own payment receipts" ON public.marketplace_payment_receipts;
CREATE POLICY "Buyers read own payment receipts"
  ON public.marketplace_payment_receipts FOR SELECT TO authenticated
  USING (buyer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Buyers read own refund transactions" ON public.marketplace_refund_transactions;
CREATE POLICY "Buyers read own refund transactions"
  ON public.marketplace_refund_transactions FOR SELECT TO authenticated
  USING (buyer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Buyers read own cancellation requests" ON public.order_cancellation_requests;
CREATE POLICY "Buyers read own cancellation requests"
  ON public.order_cancellation_requests FOR SELECT TO authenticated
  USING (buyer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Sellers read cancellation requests for own items" ON public.order_cancellation_requests;
CREATE POLICY "Sellers read cancellation requests for own items"
  ON public.order_cancellation_requests FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.order_id = order_cancellation_requests.order_id
      AND oi.seller_id = (SELECT auth.uid())
  ));

DROP POLICY IF EXISTS "Participants read cancellation request history" ON public.order_cancellation_request_history;
CREATE POLICY "Participants read cancellation request history"
  ON public.order_cancellation_request_history FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.order_cancellation_requests cr
      WHERE cr.id = order_cancellation_request_history.request_id
        AND cr.buyer_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.order_cancellation_requests cr
      JOIN public.order_items oi ON oi.order_id = cr.order_id
      WHERE cr.id = order_cancellation_request_history.request_id
        AND oi.seller_id = (SELECT auth.uid())
    )
  );

REVOKE ALL ON TABLE public.marketplace_payment_transactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.marketplace_payment_receipts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.marketplace_refund_transactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.order_cancellation_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.order_cancellation_request_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marketplace_payment_transactions TO authenticated;
GRANT SELECT ON public.marketplace_payment_receipts TO authenticated;
GRANT SELECT ON public.marketplace_refund_transactions TO authenticated;
GRANT SELECT ON public.order_cancellation_requests TO authenticated;
GRANT SELECT ON public.order_cancellation_request_history TO authenticated;

-- The payment adapter calls this only after verifying the provider's signature
-- and transaction status server-side. No browser role can execute it.
CREATE OR REPLACE FUNCTION public.record_verified_marketplace_payment(
  p_order_id uuid,
  p_provider_name text,
  p_payment_method text,
  p_provider_transaction_reference text,
  p_amount numeric,
  p_verified_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order record;
  v_user record;
  v_transaction_id uuid;
  v_receipt_id uuid;
  v_existing_payment record;
  v_receipt_number text;
  v_items jsonb;
BEGIN
  IF p_order_id IS NULL
     OR NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_payment_method), '') IS NULL
     OR NULLIF(trim(p_provider_transaction_reference), '') IS NULL
     OR p_amount IS NULL OR p_amount <= 0
     OR p_verified_at IS NULL THEN
    RAISE EXCEPTION 'Verified payment details are incomplete.';
  END IF;

  SELECT id, buyer_id, order_number, status, total_amount, delivery_phone
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found.'; END IF;

  SELECT id, order_id, amount
  INTO v_existing_payment
  FROM public.marketplace_payment_transactions
  WHERE provider_transaction_reference = trim(p_provider_transaction_reference);

  IF FOUND THEN
    IF v_existing_payment.order_id <> p_order_id
       OR round(v_existing_payment.amount, 2) <> round(p_amount, 2) THEN
      RAISE EXCEPTION 'Provider transaction reference is already linked to a different payment.';
    END IF;
    v_transaction_id := v_existing_payment.id;
    SELECT id INTO v_receipt_id
    FROM public.marketplace_payment_receipts
    WHERE payment_transaction_id = v_transaction_id;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true,
      'payment_transaction_id', v_transaction_id,
      'receipt_id', v_receipt_id
    );
  END IF;

  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending orders can be paid.';
  END IF;

  IF round(p_amount, 2) <> round(v_order.total_amount, 2) THEN
    RAISE EXCEPTION 'Verified payment amount does not match order total.';
  END IF;

  INSERT INTO public.marketplace_payment_transactions (
    order_id, buyer_id, provider_name, payment_method,
    provider_transaction_reference, amount, verified_at
  )
  VALUES (
    v_order.id, v_order.buyer_id, trim(p_provider_name), trim(p_payment_method),
    trim(p_provider_transaction_reference), p_amount, p_verified_at
  )
  RETURNING id INTO v_transaction_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_name', oi.product_name,
    'quantity', oi.quantity,
    'unit_price', oi.unit_price,
    'gross_amount', oi.gross_amount,
    'commission_amount', oi.commission_amount,
    'seller_amount', oi.seller_amount,
    'seller_id', oi.seller_id
  ) ORDER BY oi.created_at), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  SELECT raw_user_meta_data, email
  INTO v_user
  FROM auth.users
  WHERE id = v_order.buyer_id;

  v_receipt_number := 'SLB-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') ||
    '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  INSERT INTO public.marketplace_payment_receipts (
    receipt_number, payment_transaction_id, order_id, buyer_id,
    buyer_name, buyer_email, buyer_phone_masked, order_number,
    provider_name, payment_method, provider_transaction_reference,
    amount_paid, paid_at, items_snapshot
  )
  VALUES (
    v_receipt_number, v_transaction_id, v_order.id, v_order.buyer_id,
    COALESCE(v_user.raw_user_meta_data->>'full_name', v_user.raw_user_meta_data->>'name'),
    v_user.email,
    CASE WHEN v_order.delivery_phone IS NULL OR length(regexp_replace(v_order.delivery_phone, '[^0-9]', '', 'g')) < 4
      THEN NULL
      ELSE '••••' || right(regexp_replace(v_order.delivery_phone, '[^0-9]', '', 'g'), 4)
    END,
    v_order.order_number, trim(p_provider_name), trim(p_payment_method),
    trim(p_provider_transaction_reference), p_amount, p_verified_at, v_items
  )
  RETURNING id INTO v_receipt_id;

  UPDATE public.orders
  SET status = 'paid', payment_expires_at = NULL, updated_at = now()
  WHERE id = v_order.id AND status = 'pending';

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false,
    'payment_transaction_id', v_transaction_id,
    'receipt_id', v_receipt_id,
    'receipt_number', v_receipt_number
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_verified_marketplace_payment(uuid,text,text,text,numeric,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_marketplace_payment(uuid,text,text,text,numeric,timestamptz)
  TO service_role;

-- Buyers submit requests; deterministic rules classify them, but never move money.
CREATE OR REPLACE FUNCTION public.submit_order_cancellation_request(
  p_order_id uuid,
  p_reason_code text,
  p_explanation text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order record;
  v_total integer;
  v_delivered integer;
  v_shipped integer;
  v_started integer;
  v_stage text;
  v_status text;
  v_decision_reason text;
  v_request_id uuid;
  v_reference text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Tafadhali ingia kwanza.'; END IF;
  IF p_reason_code NOT IN (
    'changed_mind', 'wrong_order', 'seller_delivery_delay',
    'product_seller_issue', 'payment_pricing_problem', 'other'
  ) THEN RAISE EXCEPTION 'Sababu ya cancellation si sahihi.'; END IF;
  IF p_explanation IS NULL OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000
     OR (p_reason_code = 'other' AND char_length(trim(p_explanation)) < 20) THEN
    RAISE EXCEPTION 'Maelezo yawe na herufi 10 hadi 1,000; kwa sababu nyingine angalau herufi 20.';
  END IF;

  SELECT id, buyer_id, status, total_amount
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND buyer_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Oda haijapatikana.'; END IF;
  IF v_order.status NOT IN ('paid', 'processing', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Oda hii haiko kwenye hatua inayoruhusu cancellation request.';
  END IF;

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE status = 'delivered')::integer,
    COUNT(*) FILTER (WHERE status = 'shipped')::integer,
    COUNT(*) FILTER (WHERE status IN ('processing', 'shipped', 'delivered'))::integer
  INTO v_total, v_delivered, v_shipped, v_started
  FROM public.order_items
  WHERE order_id = v_order.id;

  IF (v_order.status = 'delivered' OR v_delivered > 0) AND v_total > 0 THEN
    v_stage := 'delivered';
    v_status := 'return_refund_required';
    v_decision_reason := 'Bidhaa tayari zimepokelewa. Tumia mchakato wa return/refund au report a problem.';
  ELSIF v_shipped > 0 OR v_order.status = 'shipped' THEN
    v_stage := 'in_transit';
    v_status := 'return_refund_required';
    v_decision_reason := 'Usafirishaji umeanza. Ombi limeelekezwa kwenye ukaguzi wa delivery/return; refund haijaidhinishwa.';
  ELSIF v_started > 0 OR v_order.status = 'processing' THEN
    v_stage := 'seller_preparing';
    v_status := 'under_review';
    v_decision_reason := 'Muuzaji ameanza maandalizi. Ombi linahitaji tathmini ya maendeleo na gharama halisi.';
  ELSE
    v_stage := 'paid_not_started';
    IF p_reason_code = 'payment_pricing_problem' THEN
      v_status := 'under_review';
      v_decision_reason := 'Hakuna bidhaa iliyoanza kuandaliwa, lakini tatizo la malipo/bei linahitaji kuhakikiwa dhidi ya transaction halisi.';
    ELSE
      v_status := 'auto_approved_refund_pending';
      v_decision_reason := 'Hakuna bidhaa iliyoanza kuandaliwa. Cancellation imekubaliwa kwa hatua ya refund review; fedha hazijarejeshwa.';
    END IF;
  END IF;

  v_reference := 'CAN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.order_cancellation_requests (
    request_reference, order_id, buyer_id, reason_code, explanation,
    order_stage, request_status, decision_reason, refund_amount_under_review
  )
  VALUES (
    v_reference, v_order.id, auth.uid(), p_reason_code, trim(p_explanation),
    v_stage, v_status, v_decision_reason, v_order.total_amount
  )
  RETURNING id INTO v_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    v_request_id, auth.uid(), NULL, v_status, v_decision_reason
  );

  INSERT INTO public.notifications (user_id, order_id, title, message, type)
  SELECT DISTINCT oi.seller_id, v_order.id,
    'Buyer ametuma cancellation request',
    'Ombi ' || v_reference || ' linahitaji kuangaliwa. Fungua Seller Center > Orders.',
    'order_update'
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  RETURN jsonb_build_object(
    'success', true, 'request_id', v_request_id,
    'request_reference', v_reference, 'request_status', v_status,
    'order_stage', v_stage, 'decision_reason', v_decision_reason,
    'refund_amount_under_review', v_order.total_amount,
    'refund_executed', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_order_cancellation_request(uuid,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_order_cancellation_request(uuid,text,text)
  TO authenticated;

-- Seller can add context to a request for an order containing their own item.
-- Seller cannot reject the request or approve/execute a refund.
CREATE OR REPLACE FUNCTION public.seller_respond_to_cancellation_request(
  p_request_id uuid,
  p_response text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_request record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Tafadhali ingia kwanza.'; END IF;
  IF p_response IS NULL OR char_length(trim(p_response)) < 10
     OR char_length(trim(p_response)) > 1000 THEN
    RAISE EXCEPTION 'Jibu liwe na herufi 10 hadi 1,000.';
  END IF;

  SELECT cr.id, cr.order_id, cr.request_status, cr.buyer_id
  INTO v_request
  FROM public.order_cancellation_requests cr
  WHERE cr.id = p_request_id
    AND EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.order_id = cr.order_id AND oi.seller_id = auth.uid()
    )
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Ombi halijapatikana au huna ruhusa.'; END IF;
  IF v_request.request_status NOT IN (
    'under_review', 'auto_approved_refund_pending', 'return_refund_required'
  ) THEN
    RAISE EXCEPTION 'Ombi hili halipokei majibu mapya.';
  END IF;

  UPDATE public.order_cancellation_requests
  SET seller_response = trim(p_response),
      seller_responded_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    p_request_id, auth.uid(), v_request.request_status,
    v_request.request_status, 'Seller response: ' || trim(p_response)
  );

  INSERT INTO public.notifications (user_id, order_id, title, message, type)
  VALUES (
    v_request.buyer_id, v_request.order_id,
    'Seller amejibu cancellation request',
    'Seller ameongeza maelezo kwenye ombi lako. Fungua Order Details kuona jibu.',
    'order_update'
  );

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_respond_to_cancellation_request(uuid,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_respond_to_cancellation_request(uuid,text)
  TO authenticated;

-- No seller may advance a line into preparation while an active cancellation
-- request is awaiting resolution. Refund/cancellation remains a separate trusted workflow.
CREATE OR REPLACE FUNCTION public.guard_seller_fulfillment_during_cancellation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.status IN ('processing', 'shipped')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND EXISTS (
       SELECT 1
       FROM public.order_cancellation_requests cr
       WHERE cr.order_id = NEW.order_id
         AND cr.request_status IN (
           'auto_approved_refund_pending', 'under_review',
           'return_refund_required', 'approved_refund_pending', 'refund_processing'
         )
     ) THEN
    RAISE EXCEPTION 'Oda ina ombi la cancellation/return linalosubiri utatuzi. Usafirishaji umesitishwa kwa muda.';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_seller_fulfillment_during_cancellation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS order_items_cancellation_fulfillment_guard ON public.order_items;
CREATE TRIGGER order_items_cancellation_fulfillment_guard
BEFORE UPDATE OF status ON public.order_items
FOR EACH ROW
EXECUTE FUNCTION public.guard_seller_fulfillment_during_cancellation();

-- A refund row can only be created by a trusted provider adapter after verification.
CREATE OR REPLACE FUNCTION public.record_verified_marketplace_refund(
  p_payment_transaction_id uuid,
  p_provider_name text,
  p_provider_refund_reference text,
  p_amount numeric,
  p_verified_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_payment record;
  v_refund_id uuid;
  v_total_refunded numeric(14,2);
BEGIN
  IF NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_provider_refund_reference), '') IS NULL
     OR p_amount IS NULL OR p_amount <= 0 OR p_verified_at IS NULL THEN
    RAISE EXCEPTION 'Verified refund details are incomplete.';
  END IF;

  SELECT id, order_id, buyer_id, provider_name, amount, currency
  INTO v_payment
  FROM public.marketplace_payment_transactions
  WHERE id = p_payment_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Original payment not found.'; END IF;

  SELECT id INTO v_refund_id
  FROM public.marketplace_refund_transactions
  WHERE provider_refund_reference = trim(p_provider_refund_reference);

  IF v_refund_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'refund_id', v_refund_id);
  END IF;

  SELECT COALESCE(sum(amount), 0)
  INTO v_total_refunded
  FROM public.marketplace_refund_transactions
  WHERE payment_transaction_id = v_payment.id;

  IF v_total_refunded + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund exceeds the verified amount paid.';
  END IF;

  INSERT INTO public.marketplace_refund_transactions (
    payment_transaction_id, order_id, buyer_id, provider_name,
    provider_refund_reference, amount, currency, verified_at
  )
  VALUES (
    v_payment.id, v_payment.order_id, v_payment.buyer_id, trim(p_provider_name),
    trim(p_provider_refund_reference), p_amount, v_payment.currency, p_verified_at
  )
  RETURNING id INTO v_refund_id;

  SELECT COALESCE(sum(amount), 0)
  INTO v_total_refunded
  FROM public.marketplace_refund_transactions
  WHERE payment_transaction_id = v_payment.id;

  IF v_total_refunded = v_payment.amount THEN
    UPDATE public.orders
    SET status = 'refunded', updated_at = now()
    WHERE id = v_payment.order_id
      AND status IN ('paid', 'processing', 'shipped', 'delivered', 'cancelled');

    IF FOUND THEN
      -- Release reserved inventory only for lines that had not entered dispatch.
      -- Goods already shipped or delivered are never restocked automatically.
      UPDATE public.products p
      SET stock = p.stock + oi.quantity
      FROM public.order_items oi
      WHERE oi.order_id = v_payment.order_id
        AND oi.product_id = p.id
        AND oi.status IN ('pending', 'processing');

      WITH items_to_update AS (
        SELECT id, status AS old_status
        FROM public.order_items
        WHERE order_id = v_payment.order_id
          AND status IN ('pending', 'processing', 'shipped', 'delivered')
      ),
      updated_items AS (
        UPDATE public.order_items oi
        SET status = 'refunded'
        FROM items_to_update pending
        WHERE oi.id = pending.id
        RETURNING oi.id, pending.old_status
      )
      INSERT INTO public.order_status_history (
        order_item_id, old_status, new_status, changed_by, note
      )
      SELECT id, old_status, 'refunded', NULL,
        'Refund kamili imethibitishwa na payment provider. Reference: ' || trim(p_provider_refund_reference)
      FROM updated_items;
    END IF;

    WITH requests_to_update AS (
      SELECT id, request_status AS old_status
      FROM public.order_cancellation_requests
      WHERE order_id = v_payment.order_id
        AND request_status IN (
          'auto_approved_refund_pending', 'under_review',
          'approved_refund_pending', 'refund_processing', 'return_refund_required'
        )
    ),
    updated_requests AS (
      UPDATE public.order_cancellation_requests cr
      SET request_status = 'refunded', updated_at = now()
      FROM requests_to_update pending
      WHERE cr.id = pending.id
      RETURNING cr.id, pending.old_status
    )
    INSERT INTO public.order_cancellation_request_history (
      request_id, actor_id, old_status, new_status, note
    )
    SELECT id, NULL, old_status, 'refunded',
      'Refund imethibitishwa na payment provider. Reference: ' || trim(p_provider_refund_reference)
    FROM updated_requests;

    INSERT INTO public.notifications (user_id, order_id, title, message, type)
    VALUES (
      v_payment.buyer_id, v_payment.order_id,
      'Refund imethibitishwa',
      'Payment provider amethibitisha refund ya TSh ' || v_total_refunded::text || '.',
      'order_update'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false,
    'refund_id', v_refund_id,
    'total_refunded', v_total_refunded,
    'original_payment_amount', v_payment.amount,
    'fully_refunded', v_total_refunded = v_payment.amount
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_verified_marketplace_refund(uuid,text,text,numeric,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_marketplace_refund(uuid,text,text,numeric,timestamptz)
  TO service_role;


-- Explicit administrator allow-list. No user is automatically made an admin.
CREATE TABLE IF NOT EXISTS public.marketplace_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketplace_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view own admin assignment" ON public.marketplace_admins;
CREATE POLICY "Admins view own admin assignment"
  ON public.marketplace_admins FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.marketplace_admins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marketplace_admins TO authenticated;

DROP POLICY IF EXISTS "Admins read all cancellation requests" ON public.order_cancellation_requests;
CREATE POLICY "Admins read all cancellation requests"
  ON public.order_cancellation_requests FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.marketplace_admins ma
    WHERE ma.user_id = (SELECT auth.uid())
  ));

DROP POLICY IF EXISTS "Admins read all cancellation request history" ON public.order_cancellation_request_history;
CREATE POLICY "Admins read all cancellation request history"
  ON public.order_cancellation_request_history FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.marketplace_admins ma
    WHERE ma.user_id = (SELECT auth.uid())
  ));

ALTER TABLE public.order_cancellation_requests
  ADD COLUMN IF NOT EXISTS appeal_explanation text,
  ADD COLUMN IF NOT EXISTS appealed_at timestamptz;

CREATE OR REPLACE FUNCTION public.admin_decide_order_cancellation_request(
  p_request_id uuid,
  p_decision text,
  p_explanation text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_request record;
  v_new_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins WHERE user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Huna ruhusa ya administrator.';
  END IF;
  IF p_decision NOT IN ('approve_refund', 'reject') THEN
    RAISE EXCEPTION 'Uamuzi haujatambulika.';
  END IF;
  IF p_explanation IS NULL OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000 THEN
    RAISE EXCEPTION 'Eleza uamuzi kwa herufi 10 hadi 1,000.';
  END IF;

  SELECT id, order_id, buyer_id, request_status
  INTO v_request
  FROM public.order_cancellation_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Cancellation request haijapatikana.'; END IF;
  IF v_request.request_status NOT IN (
    'under_review', 'return_refund_required', 'auto_approved_refund_pending'
  ) THEN
    RAISE EXCEPTION 'Ombi hili haliwezi kuamuliwa katika hali yake ya sasa.';
  END IF;

  v_new_status := CASE
    WHEN p_decision = 'approve_refund' THEN 'approved_refund_pending'
    ELSE 'rejected_with_reason'
  END;

  UPDATE public.order_cancellation_requests
  SET request_status = v_new_status,
      admin_response = trim(p_explanation),
      decision_reason = trim(p_explanation),
      decided_by = auth.uid(),
      decided_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    p_request_id, auth.uid(), v_request.request_status, v_new_status,
    'Admin decision: ' || trim(p_explanation)
  );

  INSERT INTO public.notifications (user_id, order_id, title, message, type)
  VALUES (
    v_request.buyer_id, v_request.order_id,
    'Cancellation request imepata uamuzi',
    'Ombi lako sasa lina hali: ' || v_new_status || '. ' || trim(p_explanation),
    'order_update'
  );

  RETURN jsonb_build_object('success', true, 'request_status', v_new_status);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_decide_order_cancellation_request(uuid,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_decide_order_cancellation_request(uuid,text,text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.buyer_appeal_cancellation_decision(
  p_request_id uuid,
  p_explanation text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_request record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Tafadhali ingia kwanza.'; END IF;
  IF p_explanation IS NULL OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000 THEN
    RAISE EXCEPTION 'Maelezo ya appeal yawe na herufi 10 hadi 1,000.';
  END IF;

  SELECT id, order_id, request_status
  INTO v_request
  FROM public.order_cancellation_requests
  WHERE id = p_request_id AND buyer_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Ombi halijapatikana.'; END IF;
  IF v_request.request_status <> 'rejected_with_reason' THEN
    RAISE EXCEPTION 'Appeal inaruhusiwa baada ya ombi kukataliwa tu.';
  END IF;

  UPDATE public.order_cancellation_requests
  SET request_status = 'under_review',
      appeal_explanation = trim(p_explanation),
      appealed_at = now(),
      decided_by = NULL,
      decided_at = NULL,
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.order_cancellation_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    p_request_id, auth.uid(), 'rejected_with_reason', 'under_review',
    'Buyer appeal: ' || trim(p_explanation)
  );

  RETURN jsonb_build_object('success', true, 'request_status', 'under_review');
END;
$function$;

REVOKE ALL ON FUNCTION public.buyer_appeal_cancellation_decision(uuid,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_appeal_cancellation_decision(uuid,text)
  TO authenticated;
