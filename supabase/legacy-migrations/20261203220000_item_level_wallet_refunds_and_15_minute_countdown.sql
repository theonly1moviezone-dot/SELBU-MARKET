-- SELBU MARKET: item-level refunds, a database-backed 15-minute countdown,
-- and an internal wallet refund ledger.
-- This migration does not integrate a mobile-money provider or move external funds.
-- Wallet credits are permitted only against a verified marketplace payment.

CREATE TABLE IF NOT EXISTS public.order_item_refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_reference text NOT NULL UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  payment_transaction_id uuid NOT NULL
    REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  reason_code text NOT NULL CHECK (reason_code IN (
    'changed_mind', 'wrong_order', 'seller_delivery_delay',
    'product_seller_issue', 'payment_pricing_problem', 'other'
  )),
  explanation text NOT NULL CHECK (char_length(trim(explanation)) BETWEEN 10 AND 1000),
  refund_method text NOT NULL CHECK (refund_method IN ('selbu_wallet', 'mobile_money')),
  item_refund_amount numeric(14,2) NOT NULL CHECK (item_refund_amount > 0),
  item_status_at_request text NOT NULL CHECK (
    item_status_at_request IN ('pending', 'processing', 'shipped', 'delivered')
  ),
  request_status text NOT NULL CHECK (request_status IN (
    'countdown_active',
    'return_review_required',
    'mobile_money_pending_provider',
    'wallet_credited',
    'mobile_money_refunded',
    'rejected'
  )),
  auto_process_at timestamptz,
  recovery_required boolean NOT NULL DEFAULT false,
  recovery_note text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (request_status = 'countdown_active' AND auto_process_at IS NOT NULL)
    OR request_status <> 'countdown_active'
  )
);

CREATE INDEX IF NOT EXISTS order_item_refund_requests_buyer_created_idx
  ON public.order_item_refund_requests(buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS order_item_refund_requests_due_idx
  ON public.order_item_refund_requests(auto_process_at)
  WHERE request_status = 'countdown_active';
CREATE INDEX IF NOT EXISTS order_item_refund_requests_item_created_idx
  ON public.order_item_refund_requests(order_item_id, created_at DESC);

-- One active or completed refund request per item. A rejected request may be retried.
CREATE UNIQUE INDEX IF NOT EXISTS order_item_refund_one_nonrejected_idx
  ON public.order_item_refund_requests(order_item_id)
  WHERE request_status <> 'rejected';

CREATE TABLE IF NOT EXISTS public.order_item_refund_request_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL
    REFERENCES public.order_item_refund_requests(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  old_status text,
  new_status text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_item_refund_history_request_created_idx
  ON public.order_item_refund_request_history(request_id, created_at);

-- Wallet account balance is a cached total; the immutable transaction ledger
-- is the source of truth. Browser clients receive SELECT only.
CREATE TABLE IF NOT EXISTS public.selbu_wallet_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  currency text NOT NULL DEFAULT 'TZS' CHECK (currency = 'TZS'),
  balance numeric(14,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.selbu_wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_account_id uuid NOT NULL
    REFERENCES public.selbu_wallet_accounts(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  payment_transaction_id uuid NOT NULL
    REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  refund_request_id uuid NOT NULL UNIQUE
    REFERENCES public.order_item_refund_requests(id) ON DELETE RESTRICT,
  transaction_type text NOT NULL CHECK (transaction_type = 'refund_credit'),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'TZS' CHECK (currency = 'TZS'),
  balance_after numeric(14,2) NOT NULL CHECK (balance_after >= 0),
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS selbu_wallet_transactions_user_created_idx
  ON public.selbu_wallet_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS selbu_wallet_transactions_payment_idx
  ON public.selbu_wallet_transactions(payment_transaction_id, created_at);

ALTER TABLE public.order_item_refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_refund_request_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.selbu_wallet_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.selbu_wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Refund participants read item refund requests"
  ON public.order_item_refund_requests;
CREATE POLICY "Refund participants read item refund requests"
  ON public.order_item_refund_requests FOR SELECT TO authenticated
  USING (
    buyer_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.id = order_item_refund_requests.order_item_id
        AND oi.seller_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.marketplace_admins ma
      WHERE ma.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Refund participants read item refund history"
  ON public.order_item_refund_request_history;
CREATE POLICY "Refund participants read item refund history"
  ON public.order_item_refund_request_history FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.order_item_refund_requests rr
      WHERE rr.id = order_item_refund_request_history.request_id
        AND (
          rr.buyer_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.order_items oi
            WHERE oi.id = rr.order_item_id
              AND oi.seller_id = (SELECT auth.uid())
          )
          OR EXISTS (
            SELECT 1 FROM public.marketplace_admins ma
            WHERE ma.user_id = (SELECT auth.uid())
          )
        )
    )
  );

DROP POLICY IF EXISTS "Users read own SELBU wallet account"
  ON public.selbu_wallet_accounts;
CREATE POLICY "Users read own SELBU wallet account"
  ON public.selbu_wallet_accounts FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users read own SELBU wallet transactions"
  ON public.selbu_wallet_transactions;
CREATE POLICY "Users read own SELBU wallet transactions"
  ON public.selbu_wallet_transactions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.order_item_refund_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.order_item_refund_request_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.selbu_wallet_accounts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.selbu_wallet_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.order_item_refund_requests TO authenticated;
GRANT SELECT ON public.order_item_refund_request_history TO authenticated;
GRANT SELECT ON public.selbu_wallet_accounts TO authenticated;
GRANT SELECT ON public.selbu_wallet_transactions TO authenticated;

-- Extend the payout hold evaluator so an item-level refund countdown, return,
-- pending mobile-money refund or completed wallet refund cannot release seller funds.
CREATE OR REPLACE FUNCTION public.refresh_seller_payout_holds(
  p_order_id uuid,
  p_order_item_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_changed integer := 0;
BEGIN
  UPDATE public.seller_payout_eligibility pe
  SET
    eligibility_status = CASE
      WHEN EXISTS (
        SELECT 1
        FROM public.order_cancellation_requests cr
        WHERE cr.order_id = pe.order_id
          AND (cr.order_item_id IS NULL OR cr.order_item_id = pe.order_item_id)
          AND cr.request_status IN (
            'auto_approved_refund_pending', 'under_review',
            'return_refund_required', 'approved_refund_pending',
            'refund_processing', 'refunded'
          )
      ) OR EXISTS (
        SELECT 1
        FROM public.order_item_refund_requests rr
        WHERE rr.order_id = pe.order_id
          AND rr.order_item_id = pe.order_item_id
          AND rr.request_status IN (
            'countdown_active', 'return_review_required',
            'mobile_money_pending_provider', 'wallet_credited',
            'mobile_money_refunded'
          )
      ) THEN 'on_hold'
      WHEN pe.eligibility_status = 'on_hold' THEN 'awaiting_financial_review'
      ELSE pe.eligibility_status
    END,
    hold_reason = CASE
      WHEN EXISTS (
        SELECT 1
        FROM public.order_item_refund_requests rr
        WHERE rr.order_id = pe.order_id
          AND rr.order_item_id = pe.order_item_id
          AND rr.request_status IN (
            'countdown_active', 'return_review_required',
            'mobile_money_pending_provider', 'wallet_credited',
            'mobile_money_refunded'
          )
      ) THEN 'Kuna ombi la refund la bidhaa hii au refund imesharekodiwa.'
      WHEN EXISTS (
        SELECT 1
        FROM public.order_cancellation_requests cr
        WHERE cr.order_id = pe.order_id
          AND (cr.order_item_id IS NULL OR cr.order_item_id = pe.order_item_id)
          AND cr.request_status IN (
            'auto_approved_refund_pending', 'under_review',
            'return_refund_required', 'approved_refund_pending',
            'refund_processing', 'refunded'
          )
      ) THEN 'Kuna ombi la cancellation, return au refund linalosubiri utatuzi.'
      WHEN pe.eligibility_status = 'on_hold' THEN NULL
      ELSE pe.hold_reason
    END,
    evaluated_at = now()
  WHERE pe.order_id = p_order_id
    AND (p_order_item_id IS NULL OR pe.order_item_id = p_order_item_id)
    AND pe.eligibility_status IN (
      'awaiting_financial_review', 'on_hold', 'eligible', 'queued'
    );

  GET DIAGNOSTICS v_changed = ROW_COUNT;
  RETURN v_changed;
END;
$function$;

REVOKE ALL ON FUNCTION public.refresh_seller_payout_holds(uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_seller_payout_holds(uuid,uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.refresh_payout_holds_from_item_refund_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.refresh_seller_payout_holds(NEW.order_id, NEW.order_item_id);
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.refresh_payout_holds_from_item_refund_request()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS item_refund_requests_refresh_payout_holds
  ON public.order_item_refund_requests;
CREATE TRIGGER item_refund_requests_refresh_payout_holds
AFTER INSERT OR UPDATE OF request_status
ON public.order_item_refund_requests
FOR EACH ROW
EXECUTE FUNCTION public.refresh_payout_holds_from_item_refund_request();

CREATE OR REPLACE FUNCTION public.guard_fulfillment_during_item_refund_countdown()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_refund record;
BEGIN
  -- If buyer confirms receipt during the countdown, stop the automatic refund
  -- and route the request into return review instead.
  IF NEW.status = 'delivered' AND OLD.status = 'shipped' THEN
    FOR v_refund IN
      SELECT id, request_status
      FROM public.order_item_refund_requests
      WHERE order_item_id = NEW.id
        AND request_status IN ('countdown_active', 'mobile_money_pending_provider')
      FOR UPDATE
    LOOP
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_refund.id;

      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      )
      VALUES (
        v_refund.id, NULL, v_refund.request_status, 'return_review_required',
        'Buyer amethibitisha kupokea bidhaa wakati refund countdown/provider processing ilikuwa inaendelea. Automatic refund imesimamishwa; return review inahitajika.'
      );
    END LOOP;

    RETURN NEW;
  END IF;

  IF NEW.status IN ('processing', 'shipped')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND EXISTS (
       SELECT 1
       FROM public.order_item_refund_requests rr
       WHERE rr.order_item_id = NEW.id
         AND rr.request_status IN (
           'countdown_active', 'return_review_required',
           'mobile_money_pending_provider'
         )
     ) THEN
    RAISE EXCEPTION 'Bidhaa hii ina ombi la refund linalosubiri. Usibadilishe hatua ya fulfillment kwa sasa.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_fulfillment_during_item_refund_countdown()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS order_items_guard_item_refund_fulfillment
  ON public.order_items;
CREATE TRIGGER order_items_guard_item_refund_fulfillment
BEFORE UPDATE OF status ON public.order_items
FOR EACH ROW
EXECUTE FUNCTION public.guard_fulfillment_during_item_refund_countdown();

CREATE OR REPLACE FUNCTION public.submit_order_item_refund_request(
  p_order_item_id uuid,
  p_reason_code text,
  p_explanation text,
  p_refund_method text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_item record;
  v_payment record;
  v_request_id uuid;
  v_reference text;
  v_amount numeric(14,2);
  v_initial_status text;
  v_due_at timestamptz;
  v_recovery boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwanza.';
  END IF;

  IF p_reason_code NOT IN (
    'changed_mind', 'wrong_order', 'seller_delivery_delay',
    'product_seller_issue', 'payment_pricing_problem', 'other'
  ) THEN
    RAISE EXCEPTION 'Sababu ya refund haijatambulika.';
  END IF;
  IF p_explanation IS NULL
     OR char_length(trim(p_explanation)) < 10
     OR char_length(trim(p_explanation)) > 1000
     OR (p_reason_code = 'other' AND char_length(trim(p_explanation)) < 20) THEN
    RAISE EXCEPTION 'Maelezo yawe na herufi 10 hadi 1,000; kwa sababu nyingine angalau 20.';
  END IF;
  IF p_refund_method NOT IN ('selbu_wallet', 'mobile_money') THEN
    RAISE EXCEPTION 'Chagua SELBU Wallet au Mobile Money.';
  END IF;

  SELECT
    oi.id, oi.order_id, oi.seller_id, oi.product_name, oi.quantity,
    oi.unit_price, oi.gross_amount, oi.commission_amount, oi.seller_amount,
    oi.status AS item_status, o.buyer_id, o.status AS order_status
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id
    AND o.buyer_id = auth.uid()
  FOR UPDATE OF oi, o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bidhaa haijapatikana kwenye oda yako.';
  END IF;
  IF v_item.order_status NOT IN ('paid', 'processing', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Oda lazima iwe na malipo yaliyothibitishwa.';
  END IF;
  IF v_item.item_status NOT IN ('pending', 'processing', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Bidhaa hii haiwezi kuombewa refund katika hali yake ya sasa.';
  END IF;

  SELECT id, amount, currency
  INTO v_payment
  FROM public.marketplace_payment_transactions
  WHERE order_id = v_item.order_id
    AND buyer_id = auth.uid()
    AND payment_status = 'successful'
  ORDER BY verified_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hakuna malipo yaliyothibitishwa kwa oda hii. Refund haiwezi kuanzishwa.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_cancellation_requests cr
    WHERE cr.order_id = v_item.order_id
      AND (cr.order_item_id IS NULL OR cr.order_item_id = v_item.id)
      AND cr.request_status IN (
        'auto_approved_refund_pending', 'under_review',
        'return_refund_required', 'approved_refund_pending',
        'refund_processing'
      )
  ) THEN
    RAISE EXCEPTION 'Tayari kuna ombi la cancellation/refund linalohusiana na bidhaa au oda hii.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_item_refund_requests rr
    WHERE rr.order_item_id = v_item.id
      AND rr.request_status <> 'rejected'
  ) THEN
    RAISE EXCEPTION 'Tayari kuna ombi au refund iliyokamilika kwa bidhaa hii.';
  END IF;

  v_amount := COALESCE(
    v_item.gross_amount,
    (v_item.unit_price * v_item.quantity) + COALESCE(v_item.commission_amount, 0),
    v_item.seller_amount
  );
  IF v_amount IS NULL OR v_amount <= 0 THEN
    RAISE EXCEPTION 'Kiasi cha refund ya bidhaa hakijathibitishwa.';
  END IF;

  -- A buyer-confirmed delivered item goes to return review, not the automatic
  -- pre-receipt refund countdown. A shipped but unconfirmed item can be refunded
  -- under the selected policy; the seller is separately alerted to recover it.
  IF v_item.item_status = 'delivered' THEN
    v_initial_status := 'return_review_required';
    v_due_at := NULL;
  ELSE
    v_initial_status := 'countdown_active';
    v_due_at := now() + interval '15 minutes';
    v_recovery := v_item.item_status = 'shipped';
  END IF;

  v_reference := 'SIR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.order_item_refund_requests (
    request_reference, order_id, order_item_id, buyer_id,
    payment_transaction_id, reason_code, explanation, refund_method,
    item_refund_amount, item_status_at_request, request_status,
    auto_process_at, recovery_required, recovery_note
  )
  VALUES (
    v_reference, v_item.order_id, v_item.id, auth.uid(),
    v_payment.id, p_reason_code, trim(p_explanation), p_refund_method,
    v_amount, v_item.item_status, v_initial_status,
    v_due_at, v_recovery,
    CASE WHEN v_recovery
      THEN 'Bidhaa ilikuwa imesafirishwa. Seller anatakiwa kuratibu kurejesha/kuzuia mzigo; stock haitarejeshwa kiotomatiki.'
      ELSE NULL
    END
  )
  RETURNING id INTO v_request_id;

  INSERT INTO public.order_item_refund_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    v_request_id, auth.uid(), NULL, v_initial_status,
    CASE WHEN v_initial_status = 'countdown_active'
      THEN 'Ombi limekubaliwa kuingia kwenye countdown ya dakika 15. Mfumo utalichakata baada ya muda kuisha.'
      ELSE 'Bidhaa tayari imethibitishwa kupokelewa. Ombi limepelekwa kwenye return/refund review.'
    END
  );

  INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
  VALUES
  (
    v_item.seller_id, v_item.order_id, v_item.id,
    'Buyer ameomba refund ya bidhaa',
    'Ombi ' || v_reference || ' limefunguliwa kwa bidhaa ' || v_item.product_name ||
      CASE WHEN v_due_at IS NOT NULL THEN '. Countdown ya dakika 15 imeanza.' ELSE '. Bidhaa imepokelewa; return review inahitajika.' END,
    'order_update'
  ),
  (
    auth.uid(), v_item.order_id, v_item.id,
    'Ombi lako la refund limepokelewa',
    CASE WHEN v_due_at IS NOT NULL
      THEN 'Countdown ya dakika 15 imeanza. Ikiwa umechagua SELBU Wallet, refund itachakatwa kiotomatiki baada ya muda kuisha na uthibitisho wa malipo.'
      ELSE 'Bidhaa hii tayari imethibitishwa kupokelewa. Ombi lako limepelekwa kwenye mchakato wa return/refund review.'
    END,
    'order_update'
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_request_id,
    'request_reference', v_reference,
    'request_status', v_initial_status,
    'refund_method', p_refund_method,
    'item_refund_amount', v_amount,
    'auto_process_at', v_due_at,
    'countdown_seconds', CASE WHEN v_due_at IS NULL THEN 0 ELSE 900 END,
    'recovery_required', v_recovery,
    'refund_executed', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_order_item_refund_request(uuid,text,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_order_item_refund_request(uuid,text,text,text)
  TO authenticated;

-- This worker is scheduled by pg_cron. It credits only the internal SELBU Wallet.
-- Mobile Money requests remain queued until a real provider integration exists.
CREATE OR REPLACE FUNCTION public.process_due_order_item_refund_requests()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_candidate record;
  v_request record;
  v_payment record;
  v_wallet record;
  v_existing_refunds numeric(14,2);
  v_new_balance numeric(14,2);
  v_old_item_status text;
  v_total_items integer;
  v_resolved_items integer;
  v_delivered_items integer;
  v_processed integer := 0;
BEGIN
  FOR v_candidate IN
    SELECT id, order_item_id
    FROM public.order_item_refund_requests
    WHERE request_status = 'countdown_active'
      AND auto_process_at <= now()
    ORDER BY auto_process_at, created_at
  LOOP
    -- Lock item first, then its request, then its payment. This matches buyer
    -- receipt/submission lock order and lets concurrent workers skip busy items.
    SELECT status
    INTO v_old_item_status
    FROM public.order_items
    WHERE id = v_candidate.order_item_id
    FOR UPDATE SKIP LOCKED;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    SELECT *
    INTO v_request
    FROM public.order_item_refund_requests
    WHERE id = v_candidate.id
      AND request_status = 'countdown_active'
      AND auto_process_at <= now()
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    IF v_old_item_status = 'delivered' THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;

      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      ) VALUES (
        v_request.id, NULL, 'countdown_active', 'return_review_required',
        'Bidhaa imethibitishwa kupokelewa kabla ya refund countdown kuchakatwa. Automatic refund imesimamishwa.'
      );
      CONTINUE;
    END IF;

    SELECT id, order_id, buyer_id, amount, currency
    INTO v_payment
    FROM public.marketplace_payment_transactions
    WHERE id = v_request.payment_transaction_id
    FOR UPDATE;

    IF NOT FOUND THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;
      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      ) VALUES (
        v_request.id, NULL, 'countdown_active', 'return_review_required',
        'Refund imesimamishwa kwa sababu rekodi ya malipo yaliyothibitishwa haipatikani.'
      );
      CONTINUE;
    END IF;

    IF v_request.refund_method = 'mobile_money' THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'mobile_money_pending_provider',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;

      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      )
      VALUES (
        v_request.id, NULL, 'countdown_active', 'mobile_money_pending_provider',
        'Countdown ya dakika 15 imeisha. Ombi linasubiri provider wa Mobile Money; hakuna fedha zilizotumwa.'
      );

      INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
      VALUES (
        v_request.buyer_id, v_request.order_id, v_request.order_item_id,
        'Refund inasubiri Mobile Money provider',
        'Muda wa dakika 15 umeisha. Ombi lako linasubiri kuunganishwa/kuthibitishwa na provider wa Mobile Money. Hakuna fedha zilizotumwa bado.',
        'order_update'
      );

      v_processed := v_processed + 1;
      CONTINUE;
    END IF;

    SELECT
      COALESCE((SELECT sum(rt.amount)
        FROM public.marketplace_refund_transactions rt
        WHERE rt.payment_transaction_id = v_payment.id), 0)
      +
      COALESCE((SELECT sum(wt.amount)
        FROM public.selbu_wallet_transactions wt
        WHERE wt.payment_transaction_id = v_payment.id), 0)
    INTO v_existing_refunds;

    IF v_existing_refunds + v_request.item_refund_amount > v_payment.amount THEN
      UPDATE public.order_item_refund_requests
      SET request_status = 'return_review_required',
          auto_process_at = NULL,
          updated_at = now()
      WHERE id = v_request.id;
      INSERT INTO public.order_item_refund_request_history (
        request_id, actor_id, old_status, new_status, note
      ) VALUES (
        v_request.id, NULL, 'countdown_active', 'return_review_required',
        'Automatic refund imesimamishwa kwa sababu jumla ya refunds ingeweza kuzidi malipo yaliyothibitishwa.'
      );
      CONTINUE;
    END IF;

    INSERT INTO public.selbu_wallet_accounts (user_id, currency)
    VALUES (v_request.buyer_id, 'TZS')
    ON CONFLICT (user_id) DO NOTHING;

    SELECT id, balance
    INTO v_wallet
    FROM public.selbu_wallet_accounts
    WHERE user_id = v_request.buyer_id
    FOR UPDATE;

    v_new_balance := v_wallet.balance + v_request.item_refund_amount;

    UPDATE public.selbu_wallet_accounts
    SET balance = v_new_balance, updated_at = now()
    WHERE id = v_wallet.id;

    INSERT INTO public.selbu_wallet_transactions (
      wallet_account_id, user_id, payment_transaction_id,
      refund_request_id, transaction_type, amount, currency,
      balance_after, description
    )
    VALUES (
      v_wallet.id, v_request.buyer_id, v_payment.id,
      v_request.id, 'refund_credit', v_request.item_refund_amount, 'TZS',
      v_new_balance, 'Refund ya bidhaa ' || v_request.order_item_id::text ||
        ' — ombi ' || v_request.request_reference
    );

    -- Inventory is restored only if the item never entered dispatch.
    IF v_old_item_status IN ('pending', 'processing') THEN
      UPDATE public.products p
      SET stock = p.stock + oi.quantity
      FROM public.order_items oi
      WHERE oi.id = v_request.order_item_id
        AND oi.product_id = p.id;
    END IF;

    IF v_old_item_status IN ('pending', 'processing', 'shipped') THEN
      UPDATE public.order_items
      SET status = 'refunded'
      WHERE id = v_request.order_item_id
        AND status = v_old_item_status;

      INSERT INTO public.order_status_history (
        order_item_id, old_status, new_status, changed_by, note
      )
      VALUES (
        v_request.order_item_id, v_old_item_status, 'refunded', NULL,
        'SELBU Wallet refund imewekwa baada ya countdown ya dakika 15. Reference: ' ||
          v_request.request_reference ||
          CASE WHEN v_request.recovery_required
            THEN '. Seller amepewa jukumu la kuratibu kurejesha mzigo uliokuwa safarini.'
            ELSE ''
          END
      );
    END IF;

    UPDATE public.order_item_refund_requests
    SET request_status = 'wallet_credited',
        processed_at = now(),
        updated_at = now()
    WHERE id = v_request.id;

    INSERT INTO public.order_item_refund_request_history (
      request_id, actor_id, old_status, new_status, note
    )
    VALUES (
      v_request.id, NULL, 'countdown_active', 'wallet_credited',
      'TSh ' || v_request.item_refund_amount::text ||
        ' zimeongezwa kwenye SELBU Wallet. Transaction ledger imerekodiwa.'
    );

    -- Recalculate the parent status without cancelling unrelated seller items.
    SELECT
      COUNT(*)::integer,
      COUNT(*) FILTER (WHERE status IN ('delivered', 'cancelled', 'refunded'))::integer,
      COUNT(*) FILTER (WHERE status = 'delivered')::integer
    INTO v_total_items, v_resolved_items, v_delivered_items
    FROM public.order_items
    WHERE order_id = v_request.order_id;

    IF v_total_items > 0 AND v_resolved_items = v_total_items THEN
      UPDATE public.orders
      SET status = CASE WHEN v_delivered_items > 0 THEN 'delivered' ELSE 'refunded' END,
          updated_at = now()
      WHERE id = v_request.order_id
        AND status IN ('paid', 'processing', 'shipped', 'delivered');
    ELSE
      UPDATE public.orders
      SET status = CASE
        WHEN EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_request.order_id AND status IN ('processing', 'shipped')) THEN 'processing'
        ELSE 'paid'
      END,
      updated_at = now()
      WHERE id = v_request.order_id
        AND status IN ('paid', 'processing', 'shipped');
    END IF;

    INSERT INTO public.marketplace_order_events (
      order_id, order_item_id, event_type, previous_status, new_status,
      actor_id, actor_source, metadata
    )
    VALUES (
      v_request.order_id, v_request.order_item_id, 'item_refund_wallet_credited',
      'countdown_active', 'wallet_credited', NULL, 'system',
      jsonb_build_object(
        'request_id', v_request.id,
        'request_reference', v_request.request_reference,
        'amount', v_request.item_refund_amount,
        'currency', 'TZS',
        'wallet_account_id', v_wallet.id,
        'recovery_required', v_request.recovery_required
      )
    );

    INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
    VALUES
    (
      v_request.buyer_id, v_request.order_id, v_request.order_item_id,
      'Refund imeongezwa kwenye SELBU Wallet',
      'TSh ' || v_request.item_refund_amount::text ||
        ' zimeongezwa kwenye SELBU Wallet yako. Reference: ' || v_request.request_reference,
      'order_update'
    ),
    (
      (SELECT seller_id FROM public.order_items WHERE id = v_request.order_item_id),
      v_request.order_id, v_request.order_item_id,
      'Bidhaa imewekewa refund',
      CASE WHEN v_request.recovery_required
        THEN 'Refund imekamilika kwenye SELBU Wallet. Bidhaa ilikuwa imesafirishwa; tafadhali ratibu kurejeshwa/kuzuiwa kwa mzigo.'
        ELSE 'Refund imekamilika kwenye SELBU Wallet. Bidhaa imerudishwa kwenye stock ikiwa haikuwa imesafirishwa.'
      END,
      'order_update'
    );

    v_processed := v_processed + 1;
  END LOOP;

  RETURN v_processed;
END;
$function$;

REVOKE ALL ON FUNCTION public.process_due_order_item_refund_requests()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_due_order_item_refund_requests()
  TO service_role;

-- Schedule the database worker once per minute. Re-running this migration
-- replaces only this named job; it does not alter unpaid-order expiry.
DO $schedule$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'selbu-process-item-refund-countdowns'
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'selbu-process-item-refund-countdowns',
    '* * * * *',
    'SELECT public.process_due_order_item_refund_requests();'
  );
END;
$schedule$;


-- Harden provider-refund idempotency and include internal wallet credits in
-- the same payment-level refund cap, preventing cross-channel double refunds.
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
  v_existing record;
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

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original payment not found.';
  END IF;

  SELECT id, payment_transaction_id, amount
  INTO v_existing
  FROM public.marketplace_refund_transactions
  WHERE provider_refund_reference = trim(p_provider_refund_reference);

  IF FOUND THEN
    IF v_existing.payment_transaction_id <> v_payment.id
       OR round(v_existing.amount, 2) <> round(p_amount, 2) THEN
      RAISE EXCEPTION 'Provider refund reference already belongs to a different refund.';
    END IF;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true, 'refund_id', v_existing.id
    );
  END IF;

  SELECT
    COALESCE((SELECT sum(rt.amount)
      FROM public.marketplace_refund_transactions rt
      WHERE rt.payment_transaction_id = v_payment.id), 0)
    +
    COALESCE((SELECT sum(wt.amount)
      FROM public.selbu_wallet_transactions wt
      WHERE wt.payment_transaction_id = v_payment.id), 0)
  INTO v_total_refunded;

  IF v_total_refunded + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund exceeds the remaining verified amount paid after wallet and provider refunds.';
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

  SELECT
    COALESCE((SELECT sum(rt.amount)
      FROM public.marketplace_refund_transactions rt
      WHERE rt.payment_transaction_id = v_payment.id), 0)
    +
    COALESCE((SELECT sum(wt.amount)
      FROM public.selbu_wallet_transactions wt
      WHERE wt.payment_transaction_id = v_payment.id), 0)
  INTO v_total_refunded;

  IF v_total_refunded = v_payment.amount THEN
    UPDATE public.orders
    SET status = 'refunded', updated_at = now()
    WHERE id = v_payment.order_id
      AND status IN ('paid', 'processing', 'shipped', 'delivered', 'cancelled');

    IF FOUND THEN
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
        'Refund kamili imethibitishwa. Provider reference: ' || trim(p_provider_refund_reference)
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
      'Refund imethibitishwa na provider. Reference: ' || trim(p_provider_refund_reference)
    FROM updated_requests;

    INSERT INTO public.notifications (user_id, order_id, title, message, type)
    VALUES (
      v_payment.buyer_id, v_payment.order_id,
      'Refund imethibitishwa',
      'Refund kamili ya oda imethibitishwa. Jumla iliyorejeshwa kupitia njia zote: TSh ' || v_total_refunded::text || '.',
      'order_update'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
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


-- Provider adapter entry point for an individually verified Mobile Money refund.
-- The adapter must verify the provider signature/status before calling this RPC.
CREATE OR REPLACE FUNCTION public.record_verified_order_item_mobile_money_refund(
  p_refund_request_id uuid,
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
  v_request record;
  v_payment record;
  v_request_item_id uuid;
  v_existing record;
  v_refund_id uuid;
  v_total_refunded numeric(14,2);
  v_old_item_status text;
  v_total_items integer;
  v_resolved_items integer;
  v_delivered_items integer;
BEGIN
  IF NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_provider_refund_reference), '') IS NULL
     OR p_amount IS NULL OR p_amount <= 0 OR p_verified_at IS NULL THEN
    RAISE EXCEPTION 'Verified Mobile Money refund details are incomplete.';
  END IF;

  SELECT order_item_id
  INTO v_request_item_id
  FROM public.order_item_refund_requests
  WHERE id = p_refund_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item refund request not found.';
  END IF;

  -- Match the item-first lock order used by buyer receipt confirmation and the
  -- countdown worker, avoiding a request/payment/item lock inversion.
  SELECT status
  INTO v_old_item_status
  FROM public.order_items
  WHERE id = v_request_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Refund item no longer exists.';
  END IF;

  SELECT *
  INTO v_request
  FROM public.order_item_refund_requests
  WHERE id = p_refund_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.order_item_id <> v_request_item_id THEN
    RAISE EXCEPTION 'Item refund request changed while being processed.';
  END IF;

  SELECT id, order_id, buyer_id, amount, currency
  INTO v_payment
  FROM public.marketplace_payment_transactions
  WHERE id = v_request.payment_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original verified payment not found.';
  END IF;

  SELECT id, payment_transaction_id, amount
  INTO v_existing
  FROM public.marketplace_refund_transactions
  WHERE provider_refund_reference = trim(p_provider_refund_reference);

  IF FOUND THEN
    IF v_existing.payment_transaction_id <> v_payment.id
       OR round(v_existing.amount, 2) <> round(p_amount, 2) THEN
      RAISE EXCEPTION 'Provider refund reference already belongs to a different refund.';
    END IF;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true, 'refund_id', v_existing.id
    );
  END IF;

  IF v_request.request_status <> 'mobile_money_pending_provider'
     OR v_request.refund_method <> 'mobile_money' THEN
    RAISE EXCEPTION 'This request is not waiting for a Mobile Money provider refund.';
  END IF;

  IF round(p_amount, 2) <> round(v_request.item_refund_amount, 2) THEN
    RAISE EXCEPTION 'Provider refund amount does not match the approved item refund amount.';
  END IF;

  SELECT
    COALESCE((SELECT sum(rt.amount)
      FROM public.marketplace_refund_transactions rt
      WHERE rt.payment_transaction_id = v_payment.id), 0)
    +
    COALESCE((SELECT sum(wt.amount)
      FROM public.selbu_wallet_transactions wt
      WHERE wt.payment_transaction_id = v_payment.id), 0)
  INTO v_total_refunded;

  IF v_total_refunded + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund exceeds the remaining verified payment amount.';
  END IF;

  INSERT INTO public.marketplace_refund_transactions (
    payment_transaction_id, order_id, order_item_id, buyer_id,
    provider_name, provider_refund_reference, amount, currency, verified_at
  )
  VALUES (
    v_payment.id, v_request.order_id, v_request.order_item_id, v_request.buyer_id,
    trim(p_provider_name), trim(p_provider_refund_reference),
    p_amount, v_payment.currency, p_verified_at
  )
  RETURNING id INTO v_refund_id;

  IF v_old_item_status IN ('pending', 'processing') THEN
    UPDATE public.products p
    SET stock = p.stock + oi.quantity
    FROM public.order_items oi
    WHERE oi.id = v_request.order_item_id
      AND oi.product_id = p.id;
  END IF;

  IF v_old_item_status IN ('pending', 'processing', 'shipped') THEN
    UPDATE public.order_items
    SET status = 'refunded'
    WHERE id = v_request.order_item_id
      AND status = v_old_item_status;

    INSERT INTO public.order_status_history (
      order_item_id, old_status, new_status, changed_by, note
    )
    VALUES (
      v_request.order_item_id, v_old_item_status, 'refunded', NULL,
      'Mobile Money refund imethibitishwa na provider. Reference: ' || trim(p_provider_refund_reference)
    );
  END IF;

  UPDATE public.order_item_refund_requests
  SET request_status = 'mobile_money_refunded',
      processed_at = p_verified_at,
      updated_at = now()
  WHERE id = v_request.id;

  INSERT INTO public.order_item_refund_request_history (
    request_id, actor_id, old_status, new_status, note
  )
  VALUES (
    v_request.id, NULL, 'mobile_money_pending_provider', 'mobile_money_refunded',
    'Provider amethibitisha refund ya TSh ' || p_amount::text ||
      '. Reference: ' || trim(p_provider_refund_reference)
  );

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE status IN ('delivered', 'cancelled', 'refunded'))::integer,
    COUNT(*) FILTER (WHERE status = 'delivered')::integer
  INTO v_total_items, v_resolved_items, v_delivered_items
  FROM public.order_items
  WHERE order_id = v_request.order_id;

  IF v_total_items > 0 AND v_resolved_items = v_total_items THEN
    UPDATE public.orders
    SET status = CASE WHEN v_delivered_items > 0 THEN 'delivered' ELSE 'refunded' END,
        updated_at = now()
    WHERE id = v_request.order_id
      AND status IN ('paid', 'processing', 'shipped', 'delivered');
  END IF;

  INSERT INTO public.notifications (user_id, order_id, order_item_id, title, message, type)
  VALUES
  (
    v_request.buyer_id, v_request.order_id, v_request.order_item_id,
    'Mobile Money refund imethibitishwa',
    'Provider amethibitisha refund ya TSh ' || p_amount::text ||
      '. Reference: ' || trim(p_provider_refund_reference),
    'order_update'
  ),
  (
    (SELECT seller_id FROM public.order_items WHERE id = v_request.order_item_id),
    v_request.order_id, v_request.order_item_id,
    'Refund ya bidhaa imethibitishwa',
    CASE WHEN v_request.recovery_required
      THEN 'Mobile Money refund imethibitishwa. Bidhaa ilikuwa safarini; tafadhali ratibu kurejeshwa/kuzuiwa kwa mzigo.'
      ELSE 'Mobile Money refund imethibitishwa kwa bidhaa hii.'
    END,
    'order_update'
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'refund_id', v_refund_id,
    'request_id', v_request.id,
    'request_status', 'mobile_money_refunded',
    'refund_executed', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_verified_order_item_mobile_money_refund(uuid,text,text,numeric,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_order_item_mobile_money_refund(uuid,text,text,numeric,timestamptz)
  TO service_role;

COMMENT ON TABLE public.order_item_refund_requests IS
  'Item-level buyer refund requests with database-backed 15-minute countdown. Wallet credits require a verified original payment.';
COMMENT ON TABLE public.selbu_wallet_transactions IS
  'Append-only SELBU Wallet ledger. A wallet credit is an internal marketplace liability, not a mobile-money transfer.';
COMMENT ON COLUMN public.order_item_refund_requests.recovery_required IS
  'True when a shipped but not buyer-confirmed item was refunded; seller must arrange parcel recovery. No automatic stock restoration occurs.';
