-- SELBU MARKET: customer support request creation is server-authoritative.
-- Browser users may no longer set staff-managed status, priority, SLA or intake metadata.

ALTER TABLE public.customer_support_requests
  ADD COLUMN IF NOT EXISTS order_item_id uuid REFERENCES public.order_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'website',
  ADD COLUMN IF NOT EXISTS customer_initiated boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS intake_recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS customer_verification_method text,
  ADD COLUMN IF NOT EXISTS intake_note text,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS escalation_level integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sla_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS first_response_at timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_message_at timestamptz,
  ADD COLUMN IF NOT EXISTS satisfaction_rating integer,
  ADD COLUMN IF NOT EXISTS satisfaction_feedback text;

CREATE OR REPLACE FUNCTION public.customer_care_customer_create_request_v1(
  p_full_name text,
  p_email text,
  p_phone text,
  p_category text,
  p_order_number text,
  p_order_item_id uuid,
  p_subject text,
  p_description text
)
RETURNS TABLE (id uuid, reference_number text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_order_id uuid;
  v_reference text;
  v_id uuid;
  v_order_number text := nullif(pg_catalog.btrim(coalesce(p_order_number, '')), '');
  v_department text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_full_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_full_name)) NOT BETWEEN 2 AND 100
     OR p_email IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_email)) NOT BETWEEN 5 AND 254
     OR p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     OR p_phone IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_phone)) NOT BETWEEN 7 AND 30
     OR pg_catalog.btrim(p_phone) !~ '^[+0-9() .-]{7,30}$'
     OR p_subject IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_subject)) NOT BETWEEN 4 AND 140
     OR p_description IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 15 AND 5000 THEN
    RAISE EXCEPTION 'Taarifa za ombi hazijakamilika au si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IS NULL OR p_category NOT IN (
    'Order Issues','Payment Problems','Delivery Problems','Refund Requests',
    'Product Complaints','Account Problems','Technical Issues','Other Inquiries'
  ) THEN
    RAISE EXCEPTION 'Aina ya ombi si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IN ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     AND v_order_number IS NULL THEN
    RAISE EXCEPTION 'Parent Order ID inahitajika kwa aina hii ya ombi.' USING ERRCODE = '22023';
  END IF;

  IF v_order_number IS NOT NULL THEN
    SELECT o.id, o.order_number
      INTO v_order_id, v_order_number
    FROM public.orders o
    WHERE o.buyer_id = v_actor
      AND pg_catalog.upper(o.order_number) = pg_catalog.upper(v_order_number)
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Oda haijapatikana kwenye akaunti yako.' USING ERRCODE = '42501';
    END IF;
  ELSIF p_order_item_id IS NOT NULL THEN
    RAISE EXCEPTION 'Chagua Parent Order ID kabla ya kuchagua bidhaa ya oda.' USING ERRCODE = '22023';
  END IF;

  IF p_order_item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.id = p_order_item_id AND oi.order_id = v_order_id
  ) THEN
    RAISE EXCEPTION 'Bidhaa hiyo haipo ndani ya Parent Order ID uliyochagua.' USING ERRCODE = '22023';
  END IF;

  v_department := CASE p_category
    WHEN 'Order Issues' THEN 'orders'
    WHEN 'Payment Problems' THEN 'payments'
    WHEN 'Delivery Problems' THEN 'delivery'
    WHEN 'Refund Requests' THEN 'refunds'
    WHEN 'Product Complaints' THEN 'seller_support'
    WHEN 'Account Problems' THEN 'account_security'
    WHEN 'Technical Issues' THEN 'technical'
    ELSE 'general'
  END;

  v_reference := 'SEL-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-'
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.customer_support_requests (
    reference_number, user_id, full_name, email, phone, category,
    order_number, order_item_id, channel, customer_initiated,
    intake_recorded_by, customer_verified_at, customer_verification_method,
    intake_note, subject, description, status, priority, department,
    escalation_level, resolved_at, closed_at, first_response_at,
    last_message_at, created_at, updated_at
  ) VALUES (
    v_reference, v_actor, pg_catalog.btrim(p_full_name), pg_catalog.btrim(p_email),
    pg_catalog.btrim(p_phone), p_category, v_order_number, p_order_item_id,
    'website', true, NULL, NULL, NULL, NULL,
    pg_catalog.btrim(p_subject), pg_catalog.btrim(p_description),
    'Open', 'normal', v_department, 0, NULL, NULL, NULL, NULL,
    pg_catalog.now(), pg_catalog.now()
  )
  RETURNING customer_support_requests.id INTO v_id;

  RETURN QUERY SELECT v_id, v_reference;
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) TO authenticated;

-- Remove table-level and any legacy per-column INSERT grants. Staff intake
-- continues through SECURITY DEFINER RPCs, not direct browser INSERTs.
DO $grants$
DECLARE v_column record;
BEGIN
  REVOKE INSERT ON TABLE public.customer_support_requests FROM anon, authenticated;
  FOR v_column IN
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customer_support_requests'
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%I) ON TABLE public.customer_support_requests FROM anon, authenticated',
      v_column.column_name
    );
  END LOOP;
END;
$grants$;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_priority_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_priority_check CHECK (priority IN ('low','normal','high','urgent')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_department_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_department_check CHECK (department IN ('general','orders','payments','delivery','refunds','seller_support','account_security','technical')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_escalation_level_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_escalation_level_check CHECK (escalation_level BETWEEN 0 AND 5) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_satisfaction_rating_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_satisfaction_rating_check CHECK (satisfaction_rating IS NULL OR satisfaction_rating BETWEEN 1 AND 5) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_channel_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_channel_check CHECK (channel IN ('website','whatsapp','phone','email')) NOT VALID;
  END IF;
END;
$constraints$;

CREATE OR REPLACE FUNCTION public.customer_care_set_ticket_sla()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $sla$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  ELSIF NEW.priority IS DISTINCT FROM OLD.priority OR NEW.sla_due_at IS NULL THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  END IF;
  RETURN NEW;
END;
$sla$;

DROP TRIGGER IF EXISTS customer_care_ticket_sla_trigger ON public.customer_support_requests;
CREATE TRIGGER customer_care_ticket_sla_trigger
BEFORE INSERT OR UPDATE OF priority ON public.customer_support_requests
FOR EACH ROW EXECUTE FUNCTION public.customer_care_set_ticket_sla();

     OR p_subject IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_subject)) NOT BETWEEN 4 AND 140
     OR p_description IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 15 AND 5000 THEN
    RAISE EXCEPTION 'Taarifa za ombi hazijakamilika au si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category NOT IN (
    'Order Issues','Payment Problems','Delivery Problems','Refund Requests',
    'Product Complaints','Account Problems','Technical Issues','Other Inquiries'
  ) THEN
    RAISE EXCEPTION 'Aina ya ombi si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IN ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     AND v_order_number IS NULL THEN
    RAISE EXCEPTION 'Parent Order ID inahitajika kwa aina hii ya ombi.' USING ERRCODE = '22023';
  END IF;

  IF v_order_number IS NOT NULL THEN
    SELECT o.id, o.order_number
      INTO v_order_id, v_order_number
    FROM public.orders o
    WHERE o.buyer_id = v_actor
      AND pg_catalog.upper(o.order_number) = pg_catalog.upper(v_order_number)
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Oda haijapatikana kwenye akaunti yako.' USING ERRCODE = '42501';
    END IF;
  ELSIF p_order_item_id IS NOT NULL THEN
    RAISE EXCEPTION 'Chagua Parent Order ID kabla ya kuchagua bidhaa ya oda.' USING ERRCODE = '22023';
  END IF;

  IF p_order_item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.id = p_order_item_id AND oi.order_id = v_order_id
  ) THEN
    RAISE EXCEPTION 'Bidhaa hiyo haipo ndani ya Parent Order ID uliyochagua.' USING ERRCODE = '22023';
  END IF;

  v_department := CASE p_category
    WHEN 'Order Issues' THEN 'orders'
    WHEN 'Payment Problems' THEN 'payments'
    WHEN 'Delivery Problems' THEN 'delivery'
    WHEN 'Refund Requests' THEN 'refunds'
    WHEN 'Product Complaints' THEN 'seller_support'
    WHEN 'Account Problems' THEN 'account_security'
    WHEN 'Technical Issues' THEN 'technical'
    ELSE 'general'
  END;

  v_reference := 'SEL-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-'
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.customer_support_requests (
    reference_number, user_id, full_name, email, phone, category,
    order_number, order_item_id, channel, customer_initiated,
    intake_recorded_by, customer_verified_at, customer_verification_method,
    intake_note, subject, description, status, priority, department,
    escalation_level, resolved_at, closed_at, first_response_at,
    last_message_at, created_at, updated_at
  ) VALUES (
    v_reference, v_actor, pg_catalog.btrim(p_full_name), pg_catalog.btrim(p_email),
    pg_catalog.btrim(p_phone), p_category, v_order_number, p_order_item_id,
    'website', true, NULL, NULL, NULL, NULL,
    pg_catalog.btrim(p_subject), pg_catalog.btrim(p_description),
    'Open', 'normal', v_department, 0, NULL, NULL, NULL, NULL,
    pg_catalog.now(), pg_catalog.now()
  )
  RETURNING customer_support_requests.id INTO v_id;

  RETURN QUERY SELECT v_id, v_reference;
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) TO authenticated;

-- Remove table-level and any legacy per-column INSERT grants. Staff intake
-- continues through SECURITY DEFINER RPCs, not direct browser INSERTs.
DO $grants$
DECLARE v_column record;
BEGIN
  REVOKE INSERT ON TABLE public.customer_support_requests FROM anon, authenticated;
  FOR v_column IN
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customer_support_requests'
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%I) ON TABLE public.customer_support_requests FROM anon, authenticated',
      v_column.column_name
    );
  END LOOP;
END;
$grants$;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_priority_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_priority_check CHECK (priority IN ('low','normal','high','urgent'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_department_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_department_check CHECK (department IN ('general','orders','payments','delivery','refunds','seller_support','account_security','technical'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_escalation_level_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_escalation_level_check CHECK (escalation_level BETWEEN 0 AND 5);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_satisfaction_rating_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_satisfaction_rating_check CHECK (satisfaction_rating IS NULL OR satisfaction_rating BETWEEN 1 AND 5);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_channel_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_channel_check CHECK (channel IN ('website','whatsapp','phone','email'));
  END IF;
END;
$constraints$;

CREATE OR REPLACE FUNCTION public.customer_care_set_ticket_sla()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $sla$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  ELSIF NEW.priority IS DISTINCT FROM OLD.priority OR NEW.sla_due_at IS NULL THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  END IF;
  RETURN NEW;
END;
$sla$;

DROP TRIGGER IF EXISTS customer_care_ticket_sla_trigger ON public.customer_support_requests;
CREATE TRIGGER customer_care_ticket_sla_trigger
BEFORE INSERT OR UPDATE OF priority ON public.customer_support_requests
FOR EACH ROW EXECUTE FUNCTION public.customer_care_set_ticket_sla();

     OR p_subject IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_subject)) NOT BETWEEN 4 AND 140
     OR p_description IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 15 AND 5000 THEN
    RAISE EXCEPTION 'Taarifa za ombi hazijakamilika au si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IS NULL OR p_category NOT IN (
    'Order Issues','Payment Problems','Delivery Problems','Refund Requests',
    'Product Complaints','Account Problems','Technical Issues','Other Inquiries'
  ) THEN
    RAISE EXCEPTION 'Aina ya ombi si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IN ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     AND v_order_number IS NULL THEN
    RAISE EXCEPTION 'Parent Order ID inahitajika kwa aina hii ya ombi.' USING ERRCODE = '22023';
  END IF;

  IF v_order_number IS NOT NULL THEN
    SELECT o.id, o.order_number
      INTO v_order_id, v_order_number
    FROM public.orders o
    WHERE o.buyer_id = v_actor
      AND pg_catalog.upper(o.order_number) = pg_catalog.upper(v_order_number)
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Oda haijapatikana kwenye akaunti yako.' USING ERRCODE = '42501';
    END IF;
  ELSIF p_order_item_id IS NOT NULL THEN
    RAISE EXCEPTION 'Chagua Parent Order ID kabla ya kuchagua bidhaa ya oda.' USING ERRCODE = '22023';
  END IF;

  IF p_order_item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.id = p_order_item_id AND oi.order_id = v_order_id
  ) THEN
    RAISE EXCEPTION 'Bidhaa hiyo haipo ndani ya Parent Order ID uliyochagua.' USING ERRCODE = '22023';
  END IF;

  v_department := CASE p_category
    WHEN 'Order Issues' THEN 'orders'
    WHEN 'Payment Problems' THEN 'payments'
    WHEN 'Delivery Problems' THEN 'delivery'
    WHEN 'Refund Requests' THEN 'refunds'
    WHEN 'Product Complaints' THEN 'seller_support'
    WHEN 'Account Problems' THEN 'account_security'
    WHEN 'Technical Issues' THEN 'technical'
    ELSE 'general'
  END;

  v_reference := 'SEL-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-'
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.customer_support_requests (
    reference_number, user_id, full_name, email, phone, category,
    order_number, order_item_id, channel, customer_initiated,
    intake_recorded_by, customer_verified_at, customer_verification_method,
    intake_note, subject, description, status, priority, department,
    escalation_level, resolved_at, closed_at, first_response_at,
    last_message_at, created_at, updated_at
  ) VALUES (
    v_reference, v_actor, pg_catalog.btrim(p_full_name), pg_catalog.btrim(p_email),
    pg_catalog.btrim(p_phone), p_category, v_order_number, p_order_item_id,
    'website', true, NULL, NULL, NULL, NULL,
    pg_catalog.btrim(p_subject), pg_catalog.btrim(p_description),
    'Open', 'normal', v_department, 0, NULL, NULL, NULL, NULL,
    pg_catalog.now(), pg_catalog.now()
  )
  RETURNING customer_support_requests.id INTO v_id;

  RETURN QUERY SELECT v_id, v_reference;
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) TO authenticated;

-- Remove table-level and any legacy per-column INSERT grants. Staff intake
-- continues through SECURITY DEFINER RPCs, not direct browser INSERTs.
DO $grants$
DECLARE v_column record;
BEGIN
  REVOKE INSERT ON TABLE public.customer_support_requests FROM anon, authenticated;
  FOR v_column IN
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customer_support_requests'
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%I) ON TABLE public.customer_support_requests FROM anon, authenticated',
      v_column.column_name
    );
  END LOOP;
END;
$grants$;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_priority_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_priority_check CHECK (priority IN ('low','normal','high','urgent')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_department_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_department_check CHECK (department IN ('general','orders','payments','delivery','refunds','seller_support','account_security','technical')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_escalation_level_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_escalation_level_check CHECK (escalation_level BETWEEN 0 AND 5) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_satisfaction_rating_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_satisfaction_rating_check CHECK (satisfaction_rating IS NULL OR satisfaction_rating BETWEEN 1 AND 5) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_channel_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_channel_check CHECK (channel IN ('website','whatsapp','phone','email')) NOT VALID;
  END IF;
END;
$constraints$;

CREATE OR REPLACE FUNCTION public.customer_care_set_ticket_sla()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $sla$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  ELSIF NEW.priority IS DISTINCT FROM OLD.priority OR NEW.sla_due_at IS NULL THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  END IF;
  RETURN NEW;
END;
$sla$;

DROP TRIGGER IF EXISTS customer_care_ticket_sla_trigger ON public.customer_support_requests;
CREATE TRIGGER customer_care_ticket_sla_trigger
BEFORE INSERT OR UPDATE OF priority ON public.customer_support_requests
FOR EACH ROW EXECUTE FUNCTION public.customer_care_set_ticket_sla();

     OR p_subject IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_subject)) NOT BETWEEN 4 AND 140
     OR p_description IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 15 AND 5000 THEN
    RAISE EXCEPTION 'Taarifa za ombi hazijakamilika au si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category NOT IN (
    'Order Issues','Payment Problems','Delivery Problems','Refund Requests',
    'Product Complaints','Account Problems','Technical Issues','Other Inquiries'
  ) THEN
    RAISE EXCEPTION 'Aina ya ombi si sahihi.' USING ERRCODE = '22023';
  END IF;

  IF p_category IN ('Order Issues','Payment Problems','Delivery Problems','Refund Requests','Product Complaints')
     AND v_order_number IS NULL THEN
    RAISE EXCEPTION 'Parent Order ID inahitajika kwa aina hii ya ombi.' USING ERRCODE = '22023';
  END IF;

  IF v_order_number IS NOT NULL THEN
    SELECT o.id, o.order_number
      INTO v_order_id, v_order_number
    FROM public.orders o
    WHERE o.buyer_id = v_actor
      AND pg_catalog.upper(o.order_number) = pg_catalog.upper(v_order_number)
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Oda haijapatikana kwenye akaunti yako.' USING ERRCODE = '42501';
    END IF;
  ELSIF p_order_item_id IS NOT NULL THEN
    RAISE EXCEPTION 'Chagua Parent Order ID kabla ya kuchagua bidhaa ya oda.' USING ERRCODE = '22023';
  END IF;

  IF p_order_item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.id = p_order_item_id AND oi.order_id = v_order_id
  ) THEN
    RAISE EXCEPTION 'Bidhaa hiyo haipo ndani ya Parent Order ID uliyochagua.' USING ERRCODE = '22023';
  END IF;

  v_department := CASE p_category
    WHEN 'Order Issues' THEN 'orders'
    WHEN 'Payment Problems' THEN 'payments'
    WHEN 'Delivery Problems' THEN 'delivery'
    WHEN 'Refund Requests' THEN 'refunds'
    WHEN 'Product Complaints' THEN 'seller_support'
    WHEN 'Account Problems' THEN 'account_security'
    WHEN 'Technical Issues' THEN 'technical'
    ELSE 'general'
  END;

  v_reference := 'SEL-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-'
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.customer_support_requests (
    reference_number, user_id, full_name, email, phone, category,
    order_number, order_item_id, channel, customer_initiated,
    intake_recorded_by, customer_verified_at, customer_verification_method,
    intake_note, subject, description, status, priority, department,
    escalation_level, resolved_at, closed_at, first_response_at,
    last_message_at, created_at, updated_at
  ) VALUES (
    v_reference, v_actor, pg_catalog.btrim(p_full_name), pg_catalog.btrim(p_email),
    pg_catalog.btrim(p_phone), p_category, v_order_number, p_order_item_id,
    'website', true, NULL, NULL, NULL, NULL,
    pg_catalog.btrim(p_subject), pg_catalog.btrim(p_description),
    'Open', 'normal', v_department, 0, NULL, NULL, NULL, NULL,
    pg_catalog.now(), pg_catalog.now()
  )
  RETURNING customer_support_requests.id INTO v_id;

  RETURN QUERY SELECT v_id, v_reference;
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_care_customer_create_request_v1(text,text,text,text,text,uuid,text,text) TO authenticated;

-- Remove table-level and any legacy per-column INSERT grants. Staff intake
-- continues through SECURITY DEFINER RPCs, not direct browser INSERTs.
DO $grants$
DECLARE v_column record;
BEGIN
  REVOKE INSERT ON TABLE public.customer_support_requests FROM anon, authenticated;
  FOR v_column IN
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customer_support_requests'
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%I) ON TABLE public.customer_support_requests FROM anon, authenticated',
      v_column.column_name
    );
  END LOOP;
END;
$grants$;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_priority_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_priority_check CHECK (priority IN ('low','normal','high','urgent'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_department_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_department_check CHECK (department IN ('general','orders','payments','delivery','refunds','seller_support','account_security','technical'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_escalation_level_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_escalation_level_check CHECK (escalation_level BETWEEN 0 AND 5);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_satisfaction_rating_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_satisfaction_rating_check CHECK (satisfaction_rating IS NULL OR satisfaction_rating BETWEEN 1 AND 5);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.customer_support_requests'::regclass AND conname = 'customer_support_requests_channel_check') THEN
    ALTER TABLE public.customer_support_requests ADD CONSTRAINT customer_support_requests_channel_check CHECK (channel IN ('website','whatsapp','phone','email'));
  END IF;
END;
$constraints$;

CREATE OR REPLACE FUNCTION public.customer_care_set_ticket_sla()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $sla$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  ELSIF NEW.priority IS DISTINCT FROM OLD.priority OR NEW.sla_due_at IS NULL THEN
    NEW.sla_due_at := pg_catalog.now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '15 minutes'
      WHEN 'high' THEN interval '1 hour'
      WHEN 'normal' THEN interval '4 hours'
      ELSE interval '24 hours'
    END;
  END IF;
  RETURN NEW;
END;
$sla$;

DROP TRIGGER IF EXISTS customer_care_ticket_sla_trigger ON public.customer_support_requests;
CREATE TRIGGER customer_care_ticket_sla_trigger
BEFORE INSERT OR UPDATE OF priority ON public.customer_support_requests
FOR EACH ROW EXECUTE FUNCTION public.customer_care_set_ticket_sla();
