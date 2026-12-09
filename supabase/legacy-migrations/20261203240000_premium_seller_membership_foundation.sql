-- SELBU MARKET: secure Premium Seller membership foundation.
-- Billing is manual, 30 days per verified TZS 75,000 payment.
-- No provider is assumed to be configured. Only service_role may record a verified payment.

CREATE TABLE IF NOT EXISTS public.premium_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'expired'
    CHECK (status IN ('pending_payment', 'active', 'expired', 'cancelled', 'suspended')),
  amount numeric(14,2) NOT NULL DEFAULT 75000 CHECK (amount = 75000),
  currency text NOT NULL DEFAULT 'TZS' CHECK (currency = 'TZS'),
  billing_period_days integer NOT NULL DEFAULT 30 CHECK (billing_period_days = 30),
  starts_at timestamptz,
  expires_at timestamptz,
  auto_renew boolean NOT NULL DEFAULT false CHECK (auto_renew = false),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status <> 'active') OR (starts_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at > starts_at))
);

CREATE INDEX IF NOT EXISTS premium_subscriptions_status_expiry_idx
  ON public.premium_subscriptions (status, expires_at DESC);

CREATE TABLE IF NOT EXISTS public.premium_subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.premium_subscriptions(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider_name text NOT NULL CHECK (length(trim(provider_name)) BETWEEN 2 AND 120),
  payment_method text NOT NULL CHECK (length(trim(payment_method)) BETWEEN 2 AND 80),
  provider_transaction_reference text NOT NULL UNIQUE,
  amount numeric(14,2) NOT NULL CHECK (amount = 75000),
  currency text NOT NULL DEFAULT 'TZS' CHECK (currency = 'TZS'),
  payment_status text NOT NULL DEFAULT 'verified'
    CHECK (payment_status IN ('pending', 'verified', 'failed')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((payment_status <> 'verified') OR verified_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS premium_subscription_payments_seller_created_idx
  ON public.premium_subscription_payments (seller_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.premium_subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.premium_subscriptions(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'payment_verified', 'activated', 'renewed', 'expired', 'suspended', 'reinstated'
  )),
  old_status text,
  new_status text,
  payment_id uuid REFERENCES public.premium_subscription_payments(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS premium_subscription_events_seller_created_idx
  ON public.premium_subscription_events (seller_id, created_at DESC);

ALTER TABLE public.premium_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.premium_subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.premium_subscription_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sellers read own premium subscription" ON public.premium_subscriptions;
CREATE POLICY "Sellers read own premium subscription"
  ON public.premium_subscriptions FOR SELECT TO authenticated
  USING (seller_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Admins read all premium subscriptions" ON public.premium_subscriptions;
CREATE POLICY "Admins read all premium subscriptions"
  ON public.premium_subscriptions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.marketplace_admins ma
    WHERE ma.user_id = (SELECT auth.uid())
  ));

DROP POLICY IF EXISTS "Sellers read own premium payments" ON public.premium_subscription_payments;
CREATE POLICY "Sellers read own premium payments"
  ON public.premium_subscription_payments FOR SELECT TO authenticated
  USING (seller_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Admins read all premium payments" ON public.premium_subscription_payments;
CREATE POLICY "Admins read all premium payments"
  ON public.premium_subscription_payments FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.marketplace_admins ma
    WHERE ma.user_id = (SELECT auth.uid())
  ));

DROP POLICY IF EXISTS "Sellers read own premium subscription history" ON public.premium_subscription_events;
CREATE POLICY "Sellers read own premium subscription history"
  ON public.premium_subscription_events FOR SELECT TO authenticated
  USING (seller_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Admins read all premium subscription history" ON public.premium_subscription_events;
CREATE POLICY "Admins read all premium subscription history"
  ON public.premium_subscription_events FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.marketplace_admins ma
    WHERE ma.user_id = (SELECT auth.uid())
  ));

REVOKE ALL ON public.premium_subscriptions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.premium_subscription_payments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.premium_subscription_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.premium_subscriptions TO authenticated;
GRANT SELECT ON public.premium_subscription_payments TO authenticated;
GRANT SELECT ON public.premium_subscription_events TO authenticated;
GRANT ALL ON public.premium_subscriptions TO service_role;
GRANT ALL ON public.premium_subscription_payments TO service_role;
GRANT ALL ON public.premium_subscription_events TO service_role;

-- Trusted provider adapter calls this only after verifying its callback/signature
-- and checking the provider's transaction status outside the database.
CREATE OR REPLACE FUNCTION public.record_verified_premium_payment(
  p_seller_id uuid,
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
  v_subscription public.premium_subscriptions%ROWTYPE;
  v_existing public.premium_subscription_payments%ROWTYPE;
  v_payment_id uuid;
  v_old_status text;
  v_start timestamptz;
  v_base_expiry timestamptz;
  v_expiry timestamptz;
  v_event text;
BEGIN
  -- EXECUTE is granted only to service_role; provider signature/status verification
  -- must happen in the trusted server adapter before this function is called.
  IF p_seller_id IS NULL
     OR NULLIF(trim(p_provider_name), '') IS NULL
     OR NULLIF(trim(p_payment_method), '') IS NULL
     OR NULLIF(trim(p_provider_transaction_reference), '') IS NULL
     OR p_amount IS NULL OR round(p_amount, 2) <> 75000
     OR p_verified_at IS NULL OR p_verified_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Verified Premium payment details are invalid. Expected exactly TZS 75,000.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications sa
    WHERE sa.user_id = p_seller_id AND sa.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Only an approved seller may activate Premium.';
  END IF;

  -- Serialize payments per seller before checking the provider reference.
  -- This makes concurrent duplicate callbacks idempotent instead of racing
  -- into the unique provider-reference constraint.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_seller_id::text, 0));

  SELECT * INTO v_existing
  FROM public.premium_subscription_payments
  WHERE provider_transaction_reference = trim(p_provider_transaction_reference)
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.seller_id <> p_seller_id
       OR v_existing.amount <> 75000
       OR v_existing.currency <> 'TZS'
       OR v_existing.payment_status <> 'verified' THEN
      RAISE EXCEPTION 'Provider reference is already associated with a different or invalid payment.';
    END IF;
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true,
      'payment_id', v_existing.id,
      'subscription_id', v_existing.subscription_id
    );
  END IF;

  SELECT * INTO v_subscription
  FROM public.premium_subscriptions
  WHERE seller_id = p_seller_id
  FOR UPDATE;

  IF FOUND AND v_subscription.status = 'suspended' THEN
    RAISE EXCEPTION 'This Premium membership is suspended and requires administrator review.';
  END IF;

  v_old_status := CASE WHEN v_subscription.id IS NULL THEN NULL ELSE v_subscription.status END;

  IF v_subscription.id IS NOT NULL
     AND v_subscription.status = 'active'
     AND v_subscription.expires_at > p_verified_at THEN
    v_start := v_subscription.starts_at;
    v_base_expiry := v_subscription.expires_at;
    v_event := 'renewed';
  ELSE
    v_start := p_verified_at;
    v_base_expiry := p_verified_at;
    v_event := 'activated';
  END IF;
  v_expiry := v_base_expiry + interval '30 days';

  IF v_subscription.id IS NULL THEN
    INSERT INTO public.premium_subscriptions (
      seller_id, status, starts_at, expires_at, updated_at
    )
    VALUES (p_seller_id, 'active', v_start, v_expiry, now())
    RETURNING * INTO v_subscription;
  ELSE
    UPDATE public.premium_subscriptions
    SET status = 'active',
        amount = 75000,
        currency = 'TZS',
        billing_period_days = 30,
        starts_at = v_start,
        expires_at = v_expiry,
        auto_renew = false,
        updated_at = now()
    WHERE id = v_subscription.id
    RETURNING * INTO v_subscription;
  END IF;

  INSERT INTO public.premium_subscription_payments (
    subscription_id, seller_id, provider_name, payment_method,
    provider_transaction_reference, amount, currency, payment_status, verified_at
  )
  VALUES (
    v_subscription.id, p_seller_id, trim(p_provider_name), trim(p_payment_method),
    trim(p_provider_transaction_reference), 75000, 'TZS', 'verified', p_verified_at
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status,
    payment_id, note
  )
  VALUES
    (v_subscription.id, p_seller_id, 'payment_verified', v_old_status, 'active',
      v_payment_id, 'Verified TZS 75,000 provider payment.'),
    (v_subscription.id, p_seller_id, v_event, v_old_status, 'active',
      v_payment_id, 'Premium period set to 30 days; manual renewal only.');

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false,
    'subscription_id', v_subscription.id,
    'payment_id', v_payment_id,
    'status', v_subscription.status,
    'starts_at', v_subscription.starts_at,
    'expires_at', v_subscription.expires_at,
    'billing_period_days', 30
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_verified_premium_payment(uuid,text,text,text,numeric,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_premium_payment(uuid,text,text,text,numeric,timestamptz)
  TO service_role;

CREATE OR REPLACE FUNCTION public.expire_due_premium_subscriptions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer;
BEGIN
  -- EXECUTE is granted only to postgres and service_role.
  WITH due AS (
    SELECT id, seller_id, status AS old_status
    FROM public.premium_subscriptions
    WHERE status IN ('active', 'suspended')
      AND expires_at IS NOT NULL
      AND expires_at <= now()
    FOR UPDATE SKIP LOCKED
  ),
  expired AS (
    UPDATE public.premium_subscriptions ps
    SET status = 'expired', updated_at = now()
    FROM due d
    WHERE ps.id = d.id
    RETURNING ps.id, ps.seller_id, d.old_status
  )
  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status, note
  )
  SELECT id, seller_id, 'expired', old_status, 'expired',
    'Membership period ended; ordinary product listings remain unchanged.'
  FROM expired;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.expire_due_premium_subscriptions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_due_premium_subscriptions() TO postgres, service_role;

-- Expire memberships every 15 minutes. Expiration affects Premium privileges only;
-- normal approved product listings are not changed.
DO $cron$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id
  FROM cron.job
  WHERE jobname = 'selbu-expire-premium-memberships'
  LIMIT 1;

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  PERFORM cron.schedule(
    'selbu-expire-premium-memberships',
    '*/15 * * * *',
    'SELECT public.expire_due_premium_subscriptions();'
  );
END;
$cron$;

CREATE OR REPLACE FUNCTION public.admin_suspend_premium_seller(
  p_seller_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_subscription public.premium_subscriptions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Marketplace administrator permission required.';
  END IF;
  IF p_reason IS NULL OR char_length(trim(p_reason)) < 10 OR char_length(trim(p_reason)) > 1000 THEN
    RAISE EXCEPTION 'A suspension reason of 10 to 1,000 characters is required.';
  END IF;

  SELECT * INTO v_subscription
  FROM public.premium_subscriptions
  WHERE seller_id = p_seller_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Premium subscription not found.'; END IF;
  IF v_subscription.status = 'suspended' THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'status', 'suspended');
  END IF;

  UPDATE public.premium_subscriptions
  SET status = 'suspended', updated_at = now()
  WHERE id = v_subscription.id;

  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status, actor_id, note
  )
  VALUES (
    v_subscription.id, p_seller_id, 'suspended', v_subscription.status, 'suspended',
    auth.uid(), trim(p_reason)
  );

  RETURN jsonb_build_object('success', true, 'status', 'suspended');
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_suspend_premium_seller(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_suspend_premium_seller(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reinstate_premium_seller(p_seller_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_subscription public.premium_subscriptions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Marketplace administrator permission required.';
  END IF;

  SELECT * INTO v_subscription
  FROM public.premium_subscriptions
  WHERE seller_id = p_seller_id
  FOR UPDATE;
  IF NOT FOUND OR v_subscription.status <> 'suspended' THEN
    RAISE EXCEPTION 'No suspended Premium subscription was found.';
  END IF;
  IF v_subscription.expires_at IS NULL OR v_subscription.expires_at <= now() THEN
    UPDATE public.premium_subscriptions
    SET status = 'expired', updated_at = now()
    WHERE id = v_subscription.id;

    INSERT INTO public.premium_subscription_events (
      subscription_id, seller_id, event_type, old_status, new_status, actor_id, note
    )
    VALUES (
      v_subscription.id, p_seller_id, 'expired', 'suspended', 'expired',
      auth.uid(), 'Membership period expired while suspended; a new verified payment is required.'
    );

    RETURN jsonb_build_object('success', false, 'status', 'expired', 'reason', 'A new verified payment is required.');
  END IF;

  UPDATE public.premium_subscriptions
  SET status = 'active', updated_at = now()
  WHERE id = v_subscription.id;

  INSERT INTO public.premium_subscription_events (
    subscription_id, seller_id, event_type, old_status, new_status, actor_id, note
  )
  VALUES (
    v_subscription.id, p_seller_id, 'reinstated', 'suspended', 'active',
    auth.uid(), 'Administrator reinstated an unexpired membership.'
  );

  RETURN jsonb_build_object('success', true, 'status', 'active');
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_reinstate_premium_seller(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reinstate_premium_seller(uuid) TO authenticated;

-- Public showcase RPC: one eligible product per approved Premium Seller.
-- Seller order and product choice rotate daily; no single large seller can fill the carousel.
CREATE OR REPLACE FUNCTION public.get_premium_showcase_products(p_limit integer DEFAULT 12)
RETURNS TABLE (
  product_id bigint,
  product_name text,
  price numeric,
  category text,
  image_url text,
  stock integer,
  seller_name text,
  membership_expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH eligible AS (
    SELECT
      p.id,
      p.name,
      p.price,
      p.category,
      p.image_url,
      p.stock,
      p.seller_id,
      sa.business_name,
      ps.expires_at,
      row_number() OVER (
        PARTITION BY p.seller_id
        ORDER BY md5(p.id::text || current_date::text)
      ) AS seller_product_position,
      dense_rank() OVER (
        ORDER BY md5(p.seller_id::text || current_date::text)
      ) AS seller_rotation_position
    FROM public.products p
    JOIN public.seller_applications sa
      ON sa.user_id = p.seller_id AND sa.status = 'approved'
    JOIN public.premium_subscriptions ps
      ON ps.seller_id = p.seller_id
     AND ps.status = 'active'
     AND ps.expires_at > now()
    WHERE p.is_active = true
      AND p.status = 'active'
      AND p.moderation_status = 'approved'
      AND p.stock > 0
      AND p.archived_at IS NULL
  )
  SELECT
    e.id, e.name, e.price, e.category, e.image_url, e.stock,
    e.business_name, e.expires_at
  FROM eligible e
  WHERE e.seller_product_position = 1
  ORDER BY e.seller_rotation_position
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 24);
$function$;

REVOKE ALL ON FUNCTION public.get_premium_showcase_products(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_premium_showcase_products(integer) TO anon, authenticated;

-- Return only product IDs and the public badge state; never expose seller auth UUIDs.
CREATE OR REPLACE FUNCTION public.get_premium_product_badge_status(p_product_ids bigint[])
RETURNS TABLE (product_id bigint, is_premium boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    p.id,
    COALESCE(
      sa.status = 'approved'
      AND ps.status = 'active'
      AND ps.expires_at > now(),
      false
    ) AS is_premium
  FROM public.products p
  LEFT JOIN public.seller_applications sa ON sa.user_id = p.seller_id
  LEFT JOIN public.premium_subscriptions ps ON ps.seller_id = p.seller_id
  WHERE p.id = ANY(COALESCE(p_product_ids, ARRAY[]::bigint[]))
    AND p.is_active = true
    AND p.status = 'active'
    AND p.moderation_status = 'approved'
    AND p.stock > 0
    AND p.archived_at IS NULL;
$function$;

REVOKE ALL ON FUNCTION public.get_premium_product_badge_status(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_premium_product_badge_status(bigint[]) TO anon, authenticated;
