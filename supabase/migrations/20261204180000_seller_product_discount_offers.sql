-- SELBU MARKET: Seller-controlled product discounts with server-authoritative checkout pricing.
-- Additive migration. Existing product prices remain unchanged; discounts live in a dedicated table.

CREATE TABLE IF NOT EXISTS public.product_price_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NOT NULL UNIQUE REFERENCES public.products(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  original_price numeric(14,2) NOT NULL CHECK (original_price > 0),
  offer_price numeric(14,2) NOT NULL CHECK (offer_price > 0 AND offer_price < original_price),
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_price_offers_valid_dates CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS product_price_offers_active_dates_idx
  ON public.product_price_offers (is_active, starts_at, ends_at);

ALTER TABLE public.product_price_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_price_offers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_price_offers TO anon, authenticated;

DROP POLICY IF EXISTS "Public can read currently active product offers" ON public.product_price_offers;
CREATE POLICY "Public can read currently active product offers"
ON public.product_price_offers FOR SELECT TO anon, authenticated
USING (
  is_active = true
  AND starts_at <= now()
  AND (ends_at IS NULL OR ends_at > now())
);

DROP POLICY IF EXISTS "Sellers can read their own product offers" ON public.product_price_offers;
CREATE POLICY "Sellers can read their own product offers"
ON public.product_price_offers FOR SELECT TO authenticated
USING (seller_id = (SELECT auth.uid()));

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS original_unit_price numeric(14,2),
  ADD COLUMN IF NOT EXISTS discount_amount numeric(14,2) NOT NULL DEFAULT 0;

-- Seller-owned RPC: seller can discount only their own currently approved product.
CREATE OR REPLACE FUNCTION public.seller_set_product_offer_v1(
  p_product_id bigint,
  p_original_price numeric,
  p_offer_price numeric,
  p_starts_at timestamptz DEFAULT now(),
  p_ends_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_product public.products%ROWTYPE;
  v_offer_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  IF p_product_id IS NULL OR p_original_price IS NULL OR p_offer_price IS NULL
     OR p_original_price <= 0 OR p_offer_price <= 0
     OR p_offer_price >= p_original_price THEN
    RAISE EXCEPTION 'Bei za ofa si sahihi. Bei ya ofa lazima iwe chini ya bei ya awali.';
  END IF;

  IF p_starts_at IS NULL OR (p_ends_at IS NOT NULL AND p_ends_at <= p_starts_at) THEN
    RAISE EXCEPTION 'Muda wa ofa si sahihi.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND OR v_product.seller_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Bidhaa haijapatikana kwenye akaunti yako.';
  END IF;

  IF v_product.is_active IS DISTINCT FROM true
     OR v_product.status <> 'active'
     OR v_product.moderation_status <> 'approved' THEN
    RAISE EXCEPTION 'Ni bidhaa zilizoidhinishwa na zinazouzwa pekee zinazoweza kuwekwa kwenye ofa.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_applications
    WHERE user_id = v_user_id AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Akaunti ya muuzaji haijaidhinishwa kwa sasa.';
  END IF;

  IF round(v_product.price::numeric, 2) <> round(p_original_price, 2) THEN
    RAISE EXCEPTION 'Bei ya awali lazima ilingane na bei ya sasa iliyohifadhiwa kwenye bidhaa.';
  END IF;

  INSERT INTO public.product_price_offers (
    product_id, seller_id, original_price, offer_price, is_active, starts_at, ends_at, updated_at
  )
  VALUES (
    p_product_id, v_user_id, round(p_original_price, 2), round(p_offer_price, 2), true, p_starts_at, p_ends_at, now()
  )
  ON CONFLICT (product_id) DO UPDATE SET
    seller_id = EXCLUDED.seller_id,
    original_price = EXCLUDED.original_price,
    offer_price = EXCLUDED.offer_price,
    is_active = true,
    starts_at = EXCLUDED.starts_at,
    ends_at = EXCLUDED.ends_at,
    updated_at = now()
  RETURNING id INTO v_offer_id;

  RETURN jsonb_build_object('success', true, 'offer_id', v_offer_id, 'product_id', p_product_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.seller_remove_product_offer_v1(p_product_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  UPDATE public.product_price_offers
  SET is_active = false, updated_at = now()
  WHERE product_id = p_product_id AND seller_id = v_user_id;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'OFA YA BIDHAA HAIPATIKANI KWENYE AKAUNTI YAKO.';
  END IF;

  RETURN jsonb_build_object('success', true, 'product_id', p_product_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_set_product_offer_v1(bigint,numeric,numeric,timestamptz,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_set_product_offer_v1(bigint,numeric,numeric,timestamptz,timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.seller_remove_product_offer_v1(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_remove_product_offer_v1(bigint) TO authenticated;

-- Checkout always reads the current offer from the database. Client-supplied prices are ignored.
CREATE OR REPLACE FUNCTION public.create_marketplace_order(
  p_items jsonb,
  p_delivery_phone text,
  p_delivery_address text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_buyer_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_total numeric := 0;
  v_item record;
  v_product record;
  v_offer record;
  v_rate numeric;
  v_tier_count integer;
  v_gross numeric;
  v_commission numeric;
  v_seller_amount numeric;
  v_original_price numeric;
  v_unit_price numeric;
BEGIN
  v_buyer_id := auth.uid();
  IF v_buyer_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  IF p_delivery_phone IS NULL OR length(trim(p_delivery_phone)) < 7 THEN
    RAISE EXCEPTION 'Weka namba sahihi ya simu.';
  END IF;
  IF p_delivery_address IS NULL OR length(trim(p_delivery_address)) < 5 THEN
    RAISE EXCEPTION 'Weka anwani kamili ya delivery.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Kikapu hakina bidhaa.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) AS e(item)
    WHERE jsonb_typeof(e.item) <> 'object'
       OR NOT (e.item ? 'product_id') OR NOT (e.item ? 'quantity')
       OR e.item->>'product_id' !~ '^[0-9]+$'
       OR e.item->>'quantity' !~ '^[0-9]+$'
       OR (e.item->>'product_id')::numeric <= 0
       OR (e.item->>'product_id')::numeric > 9223372036854775807
       OR (e.item->>'quantity')::numeric <= 0
       OR (e.item->>'quantity')::numeric > 10000
  ) THEN
    RAISE EXCEPTION 'Taarifa za bidhaa kwenye kikapu si sahihi.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) AS e(item)
    GROUP BY (e.item->>'product_id')::bigint
    HAVING SUM((e.item->>'quantity')::numeric) > 10000
  ) THEN
    RAISE EXCEPTION 'Idadi ya bidhaa imezidi kiwango kinachoruhusiwa.';
  END IF;

  LOCK TABLE public.marketplace_commission_tiers IN SHARE MODE;

  FOR v_item IN
    SELECT (e.item->>'product_id')::bigint AS product_id,
           SUM((e.item->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS e(item)
    GROUP BY (e.item->>'product_id')::bigint
    ORDER BY (e.item->>'product_id')::bigint
  LOOP
    SELECT id, name, price, stock, seller_id, is_active, status, moderation_status
    INTO v_product
    FROM public.products WHERE id = v_item.product_id FOR UPDATE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Bidhaa yenye ID % haipatikani.', v_item.product_id; END IF;
    IF v_product.is_active IS DISTINCT FROM TRUE
       OR v_product.status <> 'active'
       OR v_product.moderation_status <> 'approved' THEN
      RAISE EXCEPTION 'Bidhaa % haijaidhinishwa kuuzwa.', COALESCE(v_product.name, 'isiyojulikana');
    END IF;
    IF v_product.price IS NULL OR v_product.price <= 0 THEN
      RAISE EXCEPTION 'Bei ya bidhaa % si sahihi.', v_product.name;
    END IF;
    IF v_product.seller_id IS NULL THEN
      RAISE EXCEPTION 'Bidhaa % haina taarifa za muuzaji.', v_product.name;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.seller_applications sa
      WHERE sa.user_id = v_product.seller_id AND sa.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Muuzaji wa bidhaa % hajaidhinishwa.', v_product.name;
    END IF;
    IF v_product.stock < v_item.quantity THEN
      RAISE EXCEPTION 'Stock ya bidhaa % haitoshi.', v_product.name;
    END IF;

    v_original_price := v_product.price;
    v_unit_price := v_product.price;
    SELECT original_price, offer_price INTO v_offer
    FROM public.product_price_offers
    WHERE product_id = v_product.id AND seller_id = v_product.seller_id
      AND is_active = true AND starts_at <= now()
      AND (ends_at IS NULL OR ends_at > now())
    FOR SHARE;

    IF FOUND THEN
      IF v_offer.original_price = v_product.price AND v_offer.offer_price > 0
         AND v_offer.offer_price < v_product.price THEN
        v_unit_price := v_offer.offer_price;
      END IF;
    END IF;

    SELECT COUNT(*)::integer, MAX(commission_rate)
    INTO v_tier_count, v_rate
    FROM public.marketplace_commission_tiers
    WHERE (min_price_exclusive IS NULL OR v_unit_price > min_price_exclusive)
      AND (max_price_inclusive IS NULL OR v_unit_price <= max_price_inclusive);

    IF v_tier_count <> 1 THEN
      RAISE EXCEPTION 'Commission rate haijafafanuliwa vizuri kwa bidhaa %.', v_product.name;
    END IF;

    v_seller_amount := round(v_unit_price * v_item.quantity, 2);
    v_commission := round(v_unit_price * v_rate / 100 * v_item.quantity, 2);
    v_gross := v_seller_amount + v_commission;
    v_total := v_total + v_gross;
  END LOOP;

  v_order_number := 'SM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.orders (
    order_number, buyer_id, status, total_amount, delivery_address, delivery_phone
  ) VALUES (
    v_order_number, v_buyer_id, 'pending', v_total, trim(p_delivery_address), trim(p_delivery_phone)
  ) RETURNING id INTO v_order_id;

  FOR v_item IN
    SELECT (e.item->>'product_id')::bigint AS product_id,
           SUM((e.item->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS e(item)
    GROUP BY (e.item->>'product_id')::bigint
    ORDER BY (e.item->>'product_id')::bigint
  LOOP
    SELECT id, name, price, seller_id INTO v_product
    FROM public.products WHERE id = v_item.product_id;

    v_original_price := v_product.price;
    v_unit_price := v_product.price;
    SELECT original_price, offer_price INTO v_offer
    FROM public.product_price_offers
    WHERE product_id = v_product.id AND seller_id = v_product.seller_id
      AND is_active = true AND starts_at <= now()
      AND (ends_at IS NULL OR ends_at > now());

    IF FOUND AND v_offer.original_price = v_product.price
       AND v_offer.offer_price > 0 AND v_offer.offer_price < v_product.price THEN
      v_unit_price := v_offer.offer_price;
    END IF;

    SELECT commission_rate INTO v_rate
    FROM public.marketplace_commission_tiers
    WHERE (min_price_exclusive IS NULL OR v_unit_price > min_price_exclusive)
      AND (max_price_inclusive IS NULL OR v_unit_price <= max_price_inclusive);

    v_seller_amount := round(v_unit_price * v_item.quantity, 2);
    v_commission := round(v_unit_price * v_rate / 100 * v_item.quantity, 2);
    v_gross := v_seller_amount + v_commission;

    INSERT INTO public.order_items (
      order_id, product_id, seller_id, product_name, quantity,
      unit_price, original_unit_price, discount_amount, gross_amount,
      commission_rate, commission_amount, seller_amount
    ) VALUES (
      v_order_id, v_product.id, v_product.seller_id,
      COALESCE(v_product.name, 'Bidhaa'), v_item.quantity,
      v_unit_price, v_original_price,
      round((v_original_price - v_unit_price) * v_item.quantity, 2),
      v_gross, v_rate, v_commission, v_seller_amount
    );

    UPDATE public.products SET stock = stock - v_item.quantity WHERE id = v_product.id;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true, 'order_id', v_order_id, 'order_number', v_order_number,
    'total_amount', v_total, 'status', 'pending'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_marketplace_order(jsonb,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_marketplace_order(jsonb,text,text) TO authenticated;

COMMENT ON TABLE public.product_price_offers IS
  'Seller-managed discounts. Public reads are limited to currently active offers; checkout validates all prices server-side.';
