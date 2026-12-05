-- SELBU MARKET: additive reliability hardening for Animals & Plants and service bookings.
-- Safe to apply after 20261205160000 and 20261205170000.
-- Does not alter existing stock types, prices, commission rates, orders, or payment state.

BEGIN;

-- Extend the unit vocabulary without changing existing product rows or stock semantics.
ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_quantity_unit_check;

ALTER TABLE public.products
  ADD CONSTRAINT products_quantity_unit_check
  CHECK (quantity_unit IN (
    'piece','pair','dozen','kg','gram','litre','bag','sack','crate',
    'bunch','bundle','seedling','tree','plant','animal','ton','other'
  ));

COMMENT ON COLUMN public.products.quantity_unit IS
  'Unit label for stock quantity. Stock remains an integer in this release; fractional quantities require a separately reviewed end-to-end schema and checkout migration.';

-- New bookings receive a provider response deadline. Existing rows are deliberately
-- left NULL so this migration does not unexpectedly cancel old customer bookings.
ALTER TABLE public.service_bookings
  ADD COLUMN IF NOT EXISTS provider_response_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz;

-- Set the default only after the nullable column exists. This preserves NULL for
-- all legacy rows instead of assigning them an artificial expiry deadline.
ALTER TABLE public.service_bookings
  ALTER COLUMN provider_response_expires_at
  SET DEFAULT (now() + interval '24 hours');

CREATE INDEX IF NOT EXISTS service_bookings_provider_expiry_idx
  ON public.service_bookings(provider_response_expires_at)
  WHERE status = 'pending_provider_approval'
    AND provider_response_expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS service_bookings_payment_expiry_idx
  ON public.service_bookings(payment_expires_at)
  WHERE status = 'awaiting_payment'
    AND payment_expires_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.selbu_set_service_booking_payment_deadline()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF OLD.status = 'pending_provider_approval'
     AND NEW.status = 'awaiting_payment' THEN
    NEW.payment_expires_at := pg_catalog.now() + interval '30 minutes';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_set_service_booking_payment_deadline
  ON public.service_bookings;

CREATE TRIGGER selbu_set_service_booking_payment_deadline
  BEFORE UPDATE OF status ON public.service_bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.selbu_set_service_booking_payment_deadline();

-- The scheduled task only changes stale booking states. It never marks a payment
-- as paid, never issues a refund, and never transfers money.
CREATE OR REPLACE FUNCTION public.expire_pending_service_bookings_v1()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_expired integer;
BEGIN
  UPDATE public.service_bookings
  SET status = 'cancelled',
      payment_status = CASE
        WHEN payment_status = 'pending' THEN 'unpaid'
        ELSE payment_status
      END,
      updated_at = pg_catalog.now()
  WHERE
    (status = 'pending_provider_approval'
      AND provider_response_expires_at IS NOT NULL
      AND provider_response_expires_at <= pg_catalog.now())
    OR
    (status = 'awaiting_payment'
      AND payment_expires_at IS NOT NULL
      AND payment_expires_at <= pg_catalog.now());

  GET DIAGNOSTICS v_expired = ROW_COUNT;
  RETURN v_expired;
END;
$function$;

REVOKE ALL ON FUNCTION public.expire_pending_service_bookings_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_pending_service_bookings_v1() TO service_role;

-- Install/refresh a one-minute pg_cron job only when pg_cron is already available.
-- No extension is installed or enabled by this migration.
DO $cron$
DECLARE
  v_job_id bigint;
BEGIN
  IF pg_catalog.to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE 'SELECT jobid FROM cron.job WHERE jobname = $1'
      INTO v_job_id USING 'selbu-expire-service-bookings';
    IF v_job_id IS NOT NULL THEN
      EXECUTE 'SELECT cron.unschedule($1)' USING v_job_id;
    END IF;
    EXECUTE $schedule$
      SELECT cron.schedule(
        'selbu-expire-service-bookings',
        '* * * * *',
        'SELECT public.expire_pending_service_bookings_v1();'
      )
    $schedule$;
  END IF;
END;
$cron$;

COMMENT ON COLUMN public.service_bookings.provider_response_expires_at IS
  'Deadline for provider response on newly created bookings; NULL on legacy rows to preserve existing bookings.';
COMMENT ON COLUMN public.service_bookings.payment_expires_at IS
  '30-minute payment deadline assigned only after provider approval. Expiry cancels the booking; it does not create or reverse a payment.';

COMMIT;
