-- SELBU MARKET: consolidated lifecycle audit and payout protection.
-- Additive migration: preserves existing orders/order_items and RPC contracts.
-- No provider integration or money movement is introduced here.

-- Keep fulfillment approval evidence at item level.
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS seller_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS seller_approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Allow cancellation/refund workflows to target one line. NULL remains an
-- order-wide legacy request and therefore holds every payout line in that order.
ALTER TABLE public.order_cancellation_requests
  ADD COLUMN IF NOT EXISTS order_item_id uuid REFERENCES public.order_items(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS order_cancellation_item_created_idx
  ON public.order_cancellation_requests(order_item_id, created_at DESC)
  WHERE order_item_id IS NOT NULL;

-- A provider refund may optionally identify the affected line. Existing
-- provider refund rows remain order-level (NULL) and are treated conservatively.
ALTER TABLE public.marketplace_refund_transactions
  ADD COLUMN IF NOT EXISTS order_item_id uuid REFERENCES public.order_items(id) ON DELETE RESTRICT;

-- Payout eligibility is not a transfer. Expand its workflow states so active
-- disputes can hold a line without changing the seller's underlying entitlement.
ALTER TABLE public.seller_payout_eligibility
  ADD COLUMN IF NOT EXISTS hold_reason text,
  ADD COLUMN IF NOT EXISTS evaluated_at timestamptz;

ALTER TABLE public.seller_payout_eligibility
  DROP CONSTRAINT IF EXISTS seller_payout_eligibility_eligibility_status_check;

ALTER TABLE public.seller_payout_eligibility
  ADD CONSTRAINT seller_payout_eligibility_eligibility_status_check
  CHECK (eligibility_status IN (
    'awaiting_financial_review',
    'on_hold',
    'eligible',
    'queued',
    'processing',
    'paid',
    'failed'
  ));

-- Append-only operational event log. The existing order_status_history remains
-- the buyer-facing fulfillment timeline; this log also records payment and
-- payout lifecycle events in one auditable stream.
CREATE TABLE IF NOT EXISTS public.marketplace_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_item_id uuid REFERENCES public.order_items(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  previous_status text,
  new_status text,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_source text NOT NULL DEFAULT 'system'
    CHECK (actor_source IN ('user', 'system')),
  provider_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS marketplace_order_events_order_created_idx
  ON public.marketplace_order_events(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_order_events_item_created_idx
  ON public.marketplace_order_events(order_item_id, created_at DESC)
  WHERE order_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS marketplace_order_events_type_created_idx
  ON public.marketplace_order_events(event_type, created_at DESC);

ALTER TABLE public.marketplace_order_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.marketplace_order_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.marketplace_order_events TO authenticated;

DROP POLICY IF EXISTS "Order participants and admins read lifecycle events"
  ON public.marketplace_order_events;
CREATE POLICY "Order participants and admins read lifecycle events"
  ON public.marketplace_order_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = marketplace_order_events.order_id
        AND o.buyer_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.order_id = marketplace_order_events.order_id
        AND oi.seller_id = (SELECT auth.uid())
        AND (
          marketplace_order_events.order_item_id IS NULL
          OR marketplace_order_events.order_item_id = oi.id
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.marketplace_admins ma
      WHERE ma.user_id = (SELECT auth.uid())
    )
  );

-- Stamp the seller approval when the trusted seller RPC performs the existing
-- pending -> processing transition. Do not make delivery or receipt automatic.
CREATE OR REPLACE FUNCTION public.stamp_order_item_lifecycle_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'processing' THEN
    NEW.seller_approved_at := COALESCE(NEW.seller_approved_at, now());
    NEW.seller_approved_by := COALESCE(NEW.seller_approved_by, auth.uid());
  END IF;

  IF OLD.status = 'shipped' AND NEW.status = 'delivered' THEN
    NEW.delivered_at := COALESCE(NEW.delivered_at, now());
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.stamp_order_item_lifecycle_fields()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS order_items_stamp_lifecycle_fields ON public.order_items;
CREATE TRIGGER order_items_stamp_lifecycle_fields
BEFORE UPDATE OF status ON public.order_items
FOR EACH ROW
EXECUTE FUNCTION public.stamp_order_item_lifecycle_fields();

-- Central event writer. Trigger functions run in the same transaction as the
-- business operation, so a failed transition cannot leave a false event.
CREATE OR REPLACE FUNCTION public.capture_marketplace_order_status_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_event_type text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_event_type := CASE
    WHEN OLD.status = 'pending' AND NEW.status = 'paid' THEN 'payment_confirmed'
    WHEN OLD.status = 'pending' AND NEW.status = 'expired' THEN 'payment_expired'
    WHEN NEW.status = 'refunded' THEN 'order_refunded'
    ELSE 'order_status_changed'
  END;

  INSERT INTO public.marketplace_order_events (
    order_id, event_type, previous_status, new_status,
    actor_id, actor_source, metadata
  )
  VALUES (
    NEW.id, v_event_type, OLD.status, NEW.status,
    auth.uid(), CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END,
    jsonb_build_object(
      'order_number', NEW.order_number,
      'payment_expires_at', NEW.payment_expires_at
    )
  );

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.capture_marketplace_order_status_event()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_capture_lifecycle_event ON public.orders;
CREATE TRIGGER orders_capture_lifecycle_event
AFTER UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.capture_marketplace_order_status_event();

CREATE OR REPLACE FUNCTION public.capture_marketplace_order_item_status_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_event_type text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_event_type := CASE
    WHEN OLD.status = 'pending' AND NEW.status = 'processing' THEN 'seller_approved_item'
    WHEN OLD.status = 'processing' AND NEW.status = 'shipped' THEN 'shipment_recorded'
    WHEN OLD.status = 'shipped' AND NEW.status = 'delivered' THEN 'buyer_confirmed_receipt'
    WHEN NEW.status = 'refunded' THEN 'item_refunded'
    WHEN NEW.status = 'cancelled' THEN 'item_cancelled'
    ELSE 'order_item_status_changed'
  END;

  INSERT INTO public.marketplace_order_events (
    order_id, order_item_id, event_type, previous_status, new_status,
    actor_id, actor_source, metadata
  )
  VALUES (
    NEW.order_id, NEW.id, v_event_type, OLD.status, NEW.status,
    auth.uid(), CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END,
    jsonb_build_object(
      'product_name', NEW.product_name,
      'seller_id', NEW.seller_id,
      'tracking_number', NEW.tracking_number,
      'delivery_provider', NEW.delivery_provider,
      'seller_approved_at', NEW.seller_approved_at,
      'delivered_at', NEW.delivered_at
    )
  );

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.capture_marketplace_order_item_status_event()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS order_items_capture_lifecycle_event ON public.order_items;
CREATE TRIGGER order_items_capture_lifecycle_event
AFTER UPDATE OF status ON public.order_items
FOR EACH ROW
EXECUTE FUNCTION public.capture_marketplace_order_item_status_event();

-- Capture verified financial records only when the protected backend inserts
-- them. These triggers never manufacture a payment or refund.
CREATE OR REPLACE FUNCTION public.capture_marketplace_payment_insert_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.marketplace_order_events (
    order_id, event_type, actor_id, actor_source,
    provider_reference, metadata, created_at
  )
  VALUES (
    NEW.order_id, 'verified_payment_recorded', NULL, 'system',
    NEW.provider_transaction_reference,
    jsonb_build_object(
      'payment_transaction_id', NEW.id,
      'buyer_id', NEW.buyer_id,
      'provider_name', NEW.provider_name,
      'payment_method', NEW.payment_method,
      'amount', NEW.amount,
      'currency', NEW.currency,
      'verified_at', NEW.verified_at
    ),
    COALESCE(NEW.created_at, now())
  );
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.capture_marketplace_payment_insert_event()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS marketplace_payment_capture_event
  ON public.marketplace_payment_transactions;
CREATE TRIGGER marketplace_payment_capture_event
AFTER INSERT ON public.marketplace_payment_transactions
FOR EACH ROW
EXECUTE FUNCTION public.capture_marketplace_payment_insert_event();

CREATE OR REPLACE FUNCTION public.capture_marketplace_refund_insert_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.marketplace_order_events (
    order_id, order_item_id, event_type, actor_id, actor_source,
    provider_reference, metadata, created_at
  )
  VALUES (
    NEW.order_id, NEW.order_item_id, 'verified_refund_recorded', NULL, 'system',
    NEW.provider_refund_reference,
    jsonb_build_object(
      'refund_transaction_id', NEW.id,
      'payment_transaction_id', NEW.payment_transaction_id,
      'buyer_id', NEW.buyer_id,
      'provider_name', NEW.provider_name,
      'amount', NEW.amount,
      'currency', NEW.currency,
      'verified_at', NEW.verified_at
    ),
    COALESCE(NEW.created_at, now())
  );
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.capture_marketplace_refund_insert_event()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS marketplace_refund_capture_event
  ON public.marketplace_refund_transactions;
CREATE TRIGGER marketplace_refund_capture_event
AFTER INSERT ON public.marketplace_refund_transactions
FOR EACH ROW
EXECUTE FUNCTION public.capture_marketplace_refund_insert_event();

-- Re-evaluate payout holds whenever a cancellation/return/refund request or a
-- verified refund changes. Closed disputes return to financial review, never
-- straight to "paid" or "eligible".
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
            'auto_approved_refund_pending',
            'under_review',
            'return_refund_required',
            'approved_refund_pending',
            'refund_processing'
          )
      ) THEN 'on_hold'
      WHEN pe.eligibility_status = 'on_hold' THEN 'awaiting_financial_review'
      ELSE pe.eligibility_status
    END,
    hold_reason = CASE
      WHEN EXISTS (
        SELECT 1
        FROM public.order_cancellation_requests cr
        WHERE cr.order_id = pe.order_id
          AND (cr.order_item_id IS NULL OR cr.order_item_id = pe.order_item_id)
          AND cr.request_status IN (
            'auto_approved_refund_pending',
            'under_review',
            'return_refund_required',
            'approved_refund_pending',
            'refund_processing'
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

CREATE OR REPLACE FUNCTION public.refresh_payout_holds_from_cancellation_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.refresh_seller_payout_holds(NEW.order_id, NULL);
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.refresh_payout_holds_from_cancellation_request()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS cancellation_requests_refresh_payout_holds
  ON public.order_cancellation_requests;
CREATE TRIGGER cancellation_requests_refresh_payout_holds
AFTER INSERT OR UPDATE OF request_status, order_item_id
ON public.order_cancellation_requests
FOR EACH ROW
EXECUTE FUNCTION public.refresh_payout_holds_from_cancellation_request();

CREATE OR REPLACE FUNCTION public.refresh_payout_holds_from_verified_refund()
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

REVOKE ALL ON FUNCTION public.refresh_payout_holds_from_verified_refund()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS verified_refunds_refresh_payout_holds
  ON public.marketplace_refund_transactions;
CREATE TRIGGER verified_refunds_refresh_payout_holds
AFTER INSERT ON public.marketplace_refund_transactions
FOR EACH ROW
EXECUTE FUNCTION public.refresh_payout_holds_from_verified_refund();

CREATE OR REPLACE FUNCTION public.refresh_payout_hold_after_eligibility_insert()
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

REVOKE ALL ON FUNCTION public.refresh_payout_hold_after_eligibility_insert()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS payout_eligibility_refresh_hold
  ON public.seller_payout_eligibility;
CREATE TRIGGER payout_eligibility_refresh_hold
AFTER INSERT ON public.seller_payout_eligibility
FOR EACH ROW
EXECUTE FUNCTION public.refresh_payout_hold_after_eligibility_insert();

-- Log payout eligibility and subsequent controlled state changes.
CREATE OR REPLACE FUNCTION public.capture_seller_payout_eligibility_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_event_type text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_event_type := 'seller_payout_eligibility_created';
  ELSIF OLD.eligibility_status IS DISTINCT FROM NEW.eligibility_status THEN
    v_event_type := 'seller_payout_status_changed';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.marketplace_order_events (
    order_id, order_item_id, event_type, previous_status, new_status,
    actor_id, actor_source, metadata
  )
  VALUES (
    NEW.order_id, NEW.order_item_id, v_event_type,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.eligibility_status END,
    NEW.eligibility_status,
    auth.uid(), CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END,
    jsonb_build_object(
      'seller_id', NEW.seller_id,
      'gross_amount', NEW.gross_amount,
      'commission_amount', NEW.commission_amount,
      'net_amount', NEW.net_amount,
      'hold_reason', NEW.hold_reason
    )
  );
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.capture_seller_payout_eligibility_event()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS seller_payout_eligibility_capture_event
  ON public.seller_payout_eligibility;
CREATE TRIGGER seller_payout_eligibility_capture_event
AFTER INSERT OR UPDATE OF eligibility_status
ON public.seller_payout_eligibility
FOR EACH ROW
EXECUTE FUNCTION public.capture_seller_payout_eligibility_event();

COMMENT ON TABLE public.marketplace_order_events IS
  'Append-only audit stream for verified order, payment, fulfillment, refund and payout-eligibility events. Does not represent money movement.';
COMMENT ON COLUMN public.seller_payout_eligibility.eligibility_status IS
  'Operational payout state only. paid must only be set after a real, verified payout transfer.';
COMMENT ON COLUMN public.order_items.seller_approved_at IS
  'Timestamp recorded when the seller approval RPC advances this item from pending to processing.';
COMMENT ON COLUMN public.order_items.seller_approved_by IS
  'Authenticated seller recorded by the database when approving this order item.';
