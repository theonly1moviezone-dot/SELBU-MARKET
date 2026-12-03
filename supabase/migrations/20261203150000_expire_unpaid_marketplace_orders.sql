-- SELBU MARKET: expire unpaid marketplace orders after 30 minutes.
-- This migration is provider-neutral. It does NOT mark orders as paid.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz;

-- Give existing pending orders their original 30-minute deadline.
-- Existing non-pending orders do not need a payment deadline.
UPDATE public.orders
SET payment_expires_at = created_at + interval '30 minutes'
WHERE status = 'pending'
  AND payment_expires_at IS NULL;

UPDATE public.orders
SET payment_expires_at = NULL
WHERE status <> 'pending'
  AND payment_expires_at IS NOT NULL;

ALTER TABLE public.orders
  ALTER COLUMN payment_expires_at
  SET DEFAULT (now() + interval '30 minutes');

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (
    status = ANY (
      ARRAY[
        'pending'::text,
        'paid'::text,
        'processing'::text,
        'shipped'::text,
        'delivered'::text,
        'cancelled'::text,
        'refunded'::text,
        'expired'::text
      ]
    )
  );

CREATE INDEX IF NOT EXISTS orders_pending_payment_expiry_idx
  ON public.orders (payment_expires_at)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.expire_unpaid_marketplace_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_expired_count integer := 0;
BEGIN
  -- Lock each eligible order. SKIP LOCKED avoids competing workers.
  FOR v_order IN
    SELECT o.id
    FROM public.orders o
    WHERE o.status = 'pending'
      AND o.payment_expires_at IS NOT NULL
      AND o.payment_expires_at <= now()
    ORDER BY o.payment_expires_at, o.id
    FOR UPDATE SKIP LOCKED
  LOOP
    -- The status condition is a second guard against racing updates.
    UPDATE public.orders
    SET status = 'expired',
        updated_at = now()
    WHERE id = v_order.id
      AND status = 'pending';

    IF FOUND THEN
      -- Restore stock and cancel each still-pending line exactly once.
      FOR v_item IN
        SELECT oi.id, oi.product_id, oi.quantity, oi.status
        FROM public.order_items oi
        WHERE oi.order_id = v_order.id
          AND oi.status = 'pending'
        ORDER BY oi.id
        FOR UPDATE
      LOOP
        UPDATE public.products
        SET stock = stock + v_item.quantity
        WHERE id = v_item.product_id;

        UPDATE public.order_items
        SET status = 'cancelled'
        WHERE id = v_item.id
          AND status = 'pending';

        IF FOUND THEN
          INSERT INTO public.order_status_history (
            order_item_id,
            old_status,
            new_status,
            changed_by,
            note
          )
          VALUES (
            v_item.id,
            'pending',
            'cancelled',
            NULL,
            'Oda ime-expire baada ya dakika 30 bila uthibitisho wa malipo. Stock imerejeshwa na mfumo.'
          );
        END IF;
      END LOOP;

      v_expired_count := v_expired_count + 1;
    END IF;
  END LOOP;

  RETURN v_expired_count;
END;
$function$;

-- Only the database owner / trusted service role may invoke the expiry worker.
REVOKE ALL ON FUNCTION public.expire_unpaid_marketplace_orders() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.expire_unpaid_marketplace_orders() FROM anon;
REVOKE ALL ON FUNCTION public.expire_unpaid_marketplace_orders() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_marketplace_orders() TO postgres;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_marketplace_orders() TO service_role;

-- Keep exactly one named job. It checks for expired orders every minute.
DO $cron$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid
  INTO v_job_id
  FROM cron.job
  WHERE jobname = 'selbu-expire-unpaid-orders'
  LIMIT 1;

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  PERFORM cron.schedule(
    'selbu-expire-unpaid-orders',
    '* * * * *',
    'SELECT public.expire_unpaid_marketplace_orders();'
  );
END;
$cron$;
