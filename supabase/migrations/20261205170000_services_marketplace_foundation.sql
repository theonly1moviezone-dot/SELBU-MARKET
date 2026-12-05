-- SELBU MARKET: service marketplace, provider approval, payment-gated chat and receipt/refund states.
-- Payment confirmation is service-role only and must be called only after a provider webhook is verified.

CREATE TABLE IF NOT EXISTS public.marketplace_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 4 AND 120),
  service_category text NOT NULL CHECK (length(btrim(service_category)) BETWEEN 2 AND 80),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 20 AND 3000),
  location text NOT NULL CHECK (length(btrim(location)) BETWEEN 2 AND 160),
  price numeric(12,2) NOT NULL CHECK (price > 0),
  advance_amount numeric(12,2) NOT NULL CHECK (advance_amount > 0 AND advance_amount <= price),
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 15 AND 1440),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','paused')),
  is_active boolean NOT NULL DEFAULT false,
  moderation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS marketplace_services_public_idx
  ON public.marketplace_services(service_category, created_at DESC)
  WHERE status = 'approved' AND is_active = true;

CREATE INDEX IF NOT EXISTS marketplace_services_provider_idx
  ON public.marketplace_services(provider_id, created_at DESC);

ALTER TABLE public.marketplace_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_services FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marketplace_services TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.marketplace_services TO authenticated;

DROP POLICY IF EXISTS "SELBU public approved services and provider own services" ON public.marketplace_services;
CREATE POLICY "SELBU public approved services and provider own services"
  ON public.marketplace_services FOR SELECT TO anon, authenticated
  USING ((status = 'approved' AND is_active = true) OR provider_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "SELBU approved sellers create service listings" ON public.marketplace_services;
CREATE POLICY "SELBU approved sellers create service listings"
  ON public.marketplace_services FOR INSERT TO authenticated
  WITH CHECK (
    provider_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.seller_applications sa WHERE sa.user_id = (SELECT auth.uid()) AND sa.status = 'approved')
  );

DROP POLICY IF EXISTS "SELBU providers update own services" ON public.marketplace_services;
CREATE POLICY "SELBU providers update own services"
  ON public.marketplace_services FOR UPDATE TO authenticated
  USING (provider_id = (SELECT auth.uid()))
  WITH CHECK (
    provider_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.seller_applications sa WHERE sa.user_id = (SELECT auth.uid()) AND sa.status = 'approved')
  );

CREATE OR REPLACE FUNCTION public.selbu_prevent_service_provider_self_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.provider_id
     AND NOT EXISTS (SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()) THEN
    IF TG_OP = 'INSERT' AND (NEW.status <> 'pending' OR NEW.is_active <> false) THEN
      RAISE EXCEPTION 'New service listings must enter moderation as pending and inactive' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
      RAISE EXCEPTION 'Service moderation status can only be changed by SELBU moderators' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS selbu_prevent_service_provider_self_approval ON public.marketplace_services;
CREATE TRIGGER selbu_prevent_service_provider_self_approval
  BEFORE INSERT OR UPDATE ON public.marketplace_services
  FOR EACH ROW EXECUTE FUNCTION public.selbu_prevent_service_provider_self_approval();

CREATE TABLE IF NOT EXISTS public.marketplace_service_private (
  service_id uuid PRIMARY KEY REFERENCES public.marketplace_services(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider_contact text NOT NULL CHECK (length(btrim(provider_contact)) BETWEEN 7 AND 40),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.marketplace_service_private ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_service_private FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.marketplace_service_private TO authenticated;

DROP POLICY IF EXISTS "SELBU provider manages own private service contact" ON public.marketplace_service_private;
CREATE POLICY "SELBU provider manages own private service contact"
  ON public.marketplace_service_private FOR ALL TO authenticated
  USING (provider_id = (SELECT auth.uid()))
  WITH CHECK (
    provider_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.marketplace_services s WHERE s.id = service_id AND s.provider_id = (SELECT auth.uid()))
  );

CREATE TABLE IF NOT EXISTS public.marketplace_service_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.marketplace_services(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  media_url text NOT NULL CHECK (length(btrim(media_url)) > 0),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 12),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(service_id, media_url)
);
CREATE INDEX IF NOT EXISTS marketplace_service_media_order_idx
  ON public.marketplace_service_media(service_id, sort_order, created_at);
ALTER TABLE public.marketplace_service_media ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_service_media FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marketplace_service_media TO anon, authenticated;
GRANT INSERT, DELETE ON public.marketplace_service_media TO authenticated;

DROP POLICY IF EXISTS "SELBU public approved service media or provider own media" ON public.marketplace_service_media;
CREATE POLICY "SELBU public approved service media or provider own media"
  ON public.marketplace_service_media FOR SELECT TO anon, authenticated
  USING (
    provider_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = (SELECT auth.uid()))
    OR EXISTS (SELECT 1 FROM public.marketplace_services s WHERE s.id = service_id AND s.status = 'approved' AND s.is_active = true)
  );

DROP POLICY IF EXISTS "SELBU providers add media to own pending services" ON public.marketplace_service_media;
CREATE POLICY "SELBU providers add media to own pending services"
  ON public.marketplace_service_media FOR INSERT TO authenticated
  WITH CHECK (
    provider_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.marketplace_services s WHERE s.id = service_id AND s.provider_id = (SELECT auth.uid()) AND s.status = 'pending' AND s.is_active = false)
  );

DROP POLICY IF EXISTS "SELBU providers delete own service media" ON public.marketplace_service_media;
CREATE POLICY "SELBU providers delete own service media"
  ON public.marketplace_service_media FOR DELETE TO authenticated
  USING (provider_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.service_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.marketplace_services(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  scheduled_at timestamptz NOT NULL,
  buyer_notes text CHECK (buyer_notes IS NULL OR length(buyer_notes) <= 1000),
  service_price_snapshot numeric(12,2) NOT NULL CHECK (service_price_snapshot > 0),
  advance_amount_snapshot numeric(12,2) NOT NULL CHECK (advance_amount_snapshot > 0 AND advance_amount_snapshot <= service_price_snapshot),
  status text NOT NULL DEFAULT 'pending_provider_approval'
    CHECK (status IN ('pending_provider_approval','awaiting_payment','paid','in_progress','completed','cancelled','disputed','refunded')),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid','pending','paid','refunded')),
  payment_reference text,
  provider_approved_at timestamptz,
  paid_at timestamptz,
  buyer_received_at timestamptz,
  refund_requested_at timestamptz,
  payout_eligible_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_id <> provider_id)
);

CREATE TABLE IF NOT EXISTS public.service_booking_private (
  booking_id uuid PRIMARY KEY REFERENCES public.service_bookings(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  buyer_phone text NOT NULL CHECK (length(btrim(buyer_phone)) BETWEEN 7 AND 40)
);
ALTER TABLE public.service_booking_private ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_booking_private FROM PUBLIC, anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS service_bookings_provider_slot_active_uidx
  ON public.service_bookings(provider_id, scheduled_at)
  WHERE status IN ('pending_provider_approval','awaiting_payment','paid','in_progress');
CREATE INDEX IF NOT EXISTS service_bookings_buyer_created_idx ON public.service_bookings(buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS service_bookings_provider_created_idx ON public.service_bookings(provider_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS service_bookings_payment_reference_uidx ON public.service_bookings(payment_reference) WHERE payment_reference IS NOT NULL;

ALTER TABLE public.service_bookings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_bookings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_bookings TO authenticated;

DROP POLICY IF EXISTS "SELBU buyer and provider can view own service bookings" ON public.service_bookings;
CREATE POLICY "SELBU buyer and provider can view own service bookings"
  ON public.service_bookings FOR SELECT TO authenticated
  USING (buyer_id = (SELECT auth.uid()) OR provider_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "SELBU providers delete own unbooked services" ON public.marketplace_services;
CREATE POLICY "SELBU providers delete own unbooked services"
  ON public.marketplace_services FOR DELETE TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.service_bookings b WHERE b.service_id = marketplace_services.id)
  );

CREATE TABLE IF NOT EXISTS public.service_booking_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.service_bookings(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 2000),
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_booking_messages_timeline_idx
  ON public.service_booking_messages(booking_id, created_at, id);
ALTER TABLE public.service_booking_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_booking_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.service_booking_messages TO authenticated;

DROP POLICY IF EXISTS "SELBU paid booking participants view open chat" ON public.service_booking_messages;
CREATE POLICY "SELBU paid booking participants view open chat"
  ON public.service_booking_messages FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.service_bookings b
      WHERE b.id = booking_id
        AND b.payment_status = 'paid'
        AND b.buyer_received_at IS NULL
        AND (b.buyer_id = (SELECT auth.uid()) OR b.provider_id = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "SELBU paid booking participants send chat messages" ON public.service_booking_messages;
CREATE POLICY "SELBU paid booking participants send chat messages"
  ON public.service_booking_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND is_system = false
    AND EXISTS (
      SELECT 1 FROM public.service_bookings b
      WHERE b.id = booking_id
        AND b.payment_status = 'paid'
        AND b.buyer_received_at IS NULL
        AND (b.buyer_id = (SELECT auth.uid()) OR b.provider_id = (SELECT auth.uid()))
    )
  );

CREATE OR REPLACE FUNCTION public.request_service_booking_v1(
  p_service_id uuid,
  p_scheduled_at timestamptz,
  p_buyer_phone text,
  p_buyer_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_buyer uuid := auth.uid();
  v_service record;
  v_booking_id uuid;
BEGIN
  IF v_buyer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  IF p_scheduled_at IS NULL OR p_scheduled_at <= pg_catalog.now() THEN
    RAISE EXCEPTION 'Choose a future booking date and time' USING ERRCODE = '22023';
  END IF;
  IF p_buyer_phone IS NULL OR length(btrim(p_buyer_phone)) < 7 OR length(btrim(p_buyer_phone)) > 40 THEN
    RAISE EXCEPTION 'A valid contact phone is required' USING ERRCODE = '22023';
  END IF;
  SELECT s.* INTO v_service
  FROM public.marketplace_services s
  WHERE s.id = p_service_id AND s.status = 'approved' AND s.is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Service is unavailable' USING ERRCODE = 'P0002'; END IF;
  IF v_service.provider_id = v_buyer THEN RAISE EXCEPTION 'You cannot book your own service' USING ERRCODE = '42501'; END IF;
  -- Serialize booking requests for this provider, then reject overlapping active appointments.
  PERFORM 1 FROM auth.users WHERE id = v_service.provider_id FOR UPDATE;
  IF EXISTS (
    SELECT 1
    FROM public.service_bookings b
    JOIN public.marketplace_services existing_service ON existing_service.id = b.service_id
    WHERE b.provider_id = v_service.provider_id
      AND b.status IN ('pending_provider_approval','awaiting_payment','paid','in_progress')
      AND b.scheduled_at < p_scheduled_at + pg_catalog.make_interval(mins => v_service.duration_minutes)
      AND b.scheduled_at + pg_catalog.make_interval(mins => existing_service.duration_minutes) > p_scheduled_at
  ) THEN
    RAISE EXCEPTION 'The selected time overlaps another active booking' USING ERRCODE = '23P01';
  END IF;
  INSERT INTO public.service_bookings (
    service_id, buyer_id, provider_id, scheduled_at, buyer_notes,
    service_price_snapshot, advance_amount_snapshot
  ) VALUES (
    v_service.id, v_buyer, v_service.provider_id, p_scheduled_at,
    nullif(btrim(coalesce(p_buyer_notes, '')), ''), v_service.price, v_service.advance_amount
  ) RETURNING id INTO v_booking_id;
  INSERT INTO public.service_booking_private(booking_id, buyer_id, provider_id, buyer_phone)
  VALUES (v_booking_id, v_buyer, v_service.provider_id, btrim(p_buyer_phone));
  RETURN v_booking_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_service_booking_v1(p_booking_id uuid, p_approve boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_provider uuid := auth.uid();
  v_status text;
BEGIN
  IF v_provider IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  UPDATE public.service_bookings
  SET status = CASE WHEN p_approve THEN 'awaiting_payment' ELSE 'cancelled' END,
      payment_status = CASE WHEN p_approve THEN 'pending' ELSE 'unpaid' END,
      provider_approved_at = CASE WHEN p_approve THEN pg_catalog.now() ELSE provider_approved_at END,
      updated_at = pg_catalog.now()
  WHERE id = p_booking_id AND provider_id = v_provider AND status = 'pending_provider_approval'
    AND EXISTS (SELECT 1 FROM public.marketplace_services s WHERE s.id = service_bookings.service_id AND s.status = 'approved' AND s.is_active = true)
  RETURNING status INTO v_status;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Booking not found or no longer awaiting approval' USING ERRCODE = 'P0002'; END IF;
  RETURN v_status;
END;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_service_booking_payment_v1(p_booking_id uuid, p_provider_reference text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_booking public.service_bookings%ROWTYPE;
  v_service public.marketplace_services%ROWTYPE;
BEGIN
  SELECT * INTO v_booking FROM public.service_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_booking.payment_status = 'paid' AND v_booking.payment_reference = btrim(coalesce(p_provider_reference, '')) THEN RETURN true; END IF;
  IF v_booking.status <> 'awaiting_payment' OR v_booking.payment_status <> 'pending' THEN RETURN false; END IF;
  IF p_provider_reference IS NULL OR length(btrim(p_provider_reference)) < 4 OR length(btrim(p_provider_reference)) > 200 THEN
    RAISE EXCEPTION 'Verified payment reference is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_service FROM public.marketplace_services WHERE id = v_booking.service_id;
  UPDATE public.service_bookings
  SET payment_status = 'paid', status = 'paid', payment_reference = btrim(p_provider_reference),
      paid_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = p_booking_id;
  INSERT INTO public.service_booking_messages(booking_id, sender_id, message, is_system)
  VALUES
    (p_booking_id, NULL, 'Booking imethibitishwa: ' || v_service.title || ' · Booking ID: ' || p_booking_id::text || ' · Bei: TSh ' || v_booking.service_price_snapshot::text || ' · Tarehe: ' || pg_catalog.to_char(v_booking.scheduled_at AT TIME ZONE 'Africa/Dar_es_Salaam', 'DD/MM/YYYY HH24:MI'), true),
    (p_booking_id, NULL, 'Malipo ya advance yamepokelewa na kuthibitishwa. Mawasiliano ya mnunuzi na mtoa huduma sasa yamefunguliwa. Baada ya huduma kupokelewa, mnunuzi abonyeze “Nimepokea huduma”.', true);
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_service_booking_contacts_v1(p_booking_id uuid)
RETURNS TABLE (buyer_phone text, provider_contact text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  RETURN QUERY
  SELECT bp.buyer_phone, sp.provider_contact
  FROM public.service_bookings b
  JOIN public.service_booking_private bp ON bp.booking_id = b.id
  JOIN public.marketplace_service_private sp ON sp.service_id = b.service_id
  WHERE b.id = p_booking_id
    AND b.payment_status = 'paid'
    AND b.buyer_received_at IS NULL
    AND (b.buyer_id = v_user OR b.provider_id = v_user);
  IF NOT FOUND THEN RAISE EXCEPTION 'Contacts are unavailable until verified payment and remain hidden after receipt' USING ERRCODE = '42501'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_service_booking_received_v1(p_booking_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  UPDATE public.service_bookings
  SET status = 'completed', buyer_received_at = pg_catalog.now(), payout_eligible_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = p_booking_id AND buyer_id = auth.uid() AND payment_status = 'paid' AND buyer_received_at IS NULL
    AND status IN ('paid','in_progress');
  RETURN FOUND;
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_service_booking_refund_v1(p_booking_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  UPDATE public.service_bookings
  SET status = 'disputed', refund_requested_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = p_booking_id AND buyer_id = auth.uid() AND payment_status = 'paid'
    AND buyer_received_at IS NULL AND status IN ('paid','in_progress');
  RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_service_booking_v1(uuid,timestamptz,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_service_booking_v1(uuid,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_service_booking_payment_v1(uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_service_booking_contacts_v1(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_service_booking_received_v1(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_service_booking_refund_v1(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.request_service_booking_v1(uuid,timestamptz,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_service_booking_v1(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_service_booking_contacts_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_service_booking_received_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_service_booking_refund_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_service_booking_payment_v1(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_review_service_v1(
  p_service_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.marketplace_admins ma WHERE ma.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('approve','reject') THEN
    RAISE EXCEPTION 'Invalid moderation decision' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND (p_reason IS NULL OR length(btrim(p_reason)) < 5 OR length(btrim(p_reason)) > 1000) THEN
    RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.marketplace_services
  SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
      is_active = (p_decision = 'approve'),
      moderation_reason = CASE WHEN p_decision = 'reject' THEN btrim(p_reason) ELSE NULL END,
      updated_at = pg_catalog.now()
  WHERE id = p_service_id AND status = 'pending' AND is_active = false;
  RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_service_v1(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_service_v1(uuid,text,text) TO authenticated;

COMMENT ON TABLE public.service_bookings IS
  'Service booking requests. Payment confirmation is restricted to service_role after a verified provider webhook; payout_eligible_at is not a money transfer.';
COMMENT ON TABLE public.service_booking_messages IS
  'Service chat is visible and writable only to buyer/provider after verified payment, and is hidden/closed after buyer receipt.';
