-- SELBU MARKET: idempotent checkout with a single authoritative price snapshot.
-- Apply after the existing marketplace/order lifecycle migrations.
-- A retry with the same buyer + checkout key returns the original order.
-- Prices, offers, commission and stock are validated and snapshotted once per transaction.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS checkout_idempotency_key uuid,
  ADD COLUMN IF NOT EXISTS checkout_request_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_buyer_checkout_idempotency_uidx
  ON public.orders (buyer_id, checkout_idempotency_key)
  WHERE checkout_idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.create_marketplace_order(
  p_items jsonb,
  p_delivery_phone text,
  p_delivery_address text,
  p_checkout_idempotency_key uuid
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
  v_priced_items jsonb := '[]'::jsonb;
  v_normalized_items jsonb;
  v_request_hash text;
  v_existing public.orders%ROWTYPE;
  v_rows_updated integer;
BEGIN
  v_buyer_id := auth.uid();
  IF v_buyer_id IS NULL THEN
    RAISE EXCEPTION 'Tafadhali ingia kwenye akaunti yako.';
  END IF;

  IF p_checkout_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Checkout key haipo. Tafadhali jaribu tena.';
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
    SELECT 1
    FROM jsonb_array_elements(p_items) AS e(item)
    WHERE jsonb_typeof(e.item) <> 'object'
       OR NOT (e.item ? 'product_id')
       OR NOT (e.item ? 'quantity')
       OR e.item->>'product_id' !~ '^[0-9]+$'
       OR e.item->>'quantity' !~ '^[0-9]+$'
       OR (e.item->>'product_id')::numeric <= 0
       OR (e.item->>'product_id')::numeric > 9223372036854775807
       OR (e.item->>'quantity')::numeric <= 0
       OR (e.item->>'quantity')::numeric > 10000
  ) THEN
    RAISE EXCEPTION 'Taarifa za bidhaa kwenye kikapu si sahihi.';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object('product_id', grouped.product_id, 'quantity', grouped.quantity)
    ORDER BY grouped.product_id
  )
  INTO v_normalized_items
  FROM (
    SELECT
      (e.item->>'product_id')::bigint AS product_id,
      SUM((e.item->>'quantity')::numeric)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS e(item)
    GROUP BY (e.item->>'product_id')::bigint
  ) AS grouped;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_normalized_items) AS e(item)
    WHERE (e.item->>'quantity')::integer > 10000
  ) THEN
    RAISE EXCEPTION 'Idadi ya bidhaa imezidi kiwango kinachoruhusiwa.';
  END IF;

  v_request_hash := md5(
    v_normalized_items::text || '|' ||
    trim(p_delivery_phone) || '|' ||
    trim(p_delivery_address)
  );

  -- Serialize retries for the same buyer/key, including concurrent requests.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(v_buyer_id::text || ':' || p_checkout_idempotency_key::text, 0)
  );

  SELECT *
  INTO v_existing
  FROM public.orders
  WHERE buyer_id = v_buyer_id
    AND checkout_idempotency_key = p_checkout_idempotency_key
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.checkout_request_hash IS DISTINCT FROM v_request_hash THEN
      RAISE EXCEPTION 'Checkout key hii tayari imetumika kwa kikapu au anwani tofauti. Anzisha checkout mpya.';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'total_amount', v_existing.total_amount,
      'status', v_existing.status,
      'idempotent_replay', true
    );
  END IF;

  LOCK TABLE public.marketplace_commission_tiers IN SHARE MODE;

  -- Validate and price every product once. Product row locks remain held
  -- until the transaction ends, so stock cannot be sold concurrently.
  FOR v_item IN
    SELECT
      (e.item->>'product_id')::bigint AS product_id,
      (e.item->>'quantity')::integer AS quantity
    FROM jsonb_array_elements(v_normalized_items) AS e(item)
    ORDER BY (e.item->>'product_id')::bigint
  LOOP
    SELECT id, name, price, stock, seller_id, is_active, status, moderation_status
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Bidhaa yenye ID % haipatikani.', v_item.product_id;
    END IF;

    IF v_product.is_active IS DISTINCT FROM TRUE
       OR v_product.status IS DISTINCT FROM 'active'
       OR v_product.moderation_status IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'Bidhaa % haijaidhinishwa kuuzwa.', COALESCE(v_product.name, 'isiyojulikana');
    END IF;

    IF v_product.price IS NULL OR v_product.price <= 0 THEN
      RAISE EXCEPTION 'Bei ya bidhaa % si sahihi.', v_product.name;
    END IF;

    IF v_product.seller_id IS NULL THEN
      RAISE EXCEPTION 'Bidhaa % haina taarifa za muuzaji.', v_product.name;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.seller_applications sa
      WHERE sa.user_id = v_product.seller_id
        AND sa.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Muuzaji wa bidhaa % hajaidhinishwa.', v_product.name;
    END IF;

    IF COALESCE(v_product.stock, 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Stock ya bidhaa % haitoshi.', v_product.name;
    END IF;

    v_original_price := v_product.price;
    v_unit_price := v_product.price;

    SELECT original_price, offer_price
    INTO v_offer
    FROM public.product_price_offers
    WHERE product_id = v_product.id
      AND seller_id = v_product.seller_id
      AND is_active = true
      AND starts_at <= now()
      AND (ends_at IS NULL OR ends_at > now())
    ORDER BY starts_at DESC
    LIMIT 1
    FOR SHARE;

    IF FOUND
       AND v_offer.original_price = v_product.price
       AND v_offer.offer_price > 0
       AND v_offer.offer_price < v_product.price THEN
      v_unit_price := v_offer.offer_price;
    END IF;

    SELECT COUNT(*)::integer, MAX(commission_rate)
    INTO v_tier_count, v_rate
    FROM public.marketplace_commission_tiers
    WHERE (min_price_exclusive IS NULL OR v_unit_price > min_price_exclusive)
      AND (max_price_inclusive IS NULL OR v_unit_price <= max_price_inclusive);

    IF v_tier_count <> 1 OR v_rate IS NULL OR v_rate < 0 OR v_rate > 100 THEN
      RAISE EXCEPTION 'Commission rate haijafafanuliwa vizuri kwa bidhaa %.', v_product.name;
    END IF;

    v_seller_amount := round(v_unit_price * v_item.quantity, 2);
    v_commission := round(v_unit_price * v_rate / 100 * v_item.quantity, 2);
    v_gross := v_seller_amount + v_commission;
    v_total := v_total + v_gross;

    v_priced_items := v_priced_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', COALESCE(v_product.name, 'Bidhaa'),
        'seller_id', v_product.seller_id,
        'quantity', v_item.quantity,
        'unit_price', v_unit_price,
        'original_unit_price', v_original_price,
        'discount_amount', round((v_original_price - v_unit_price) * v_item.quantity, 2),
        'gross_amount', v_gross,
        'commission_rate', v_rate,
        'commission_amount', v_commission,
        'seller_amount', v_seller_amount
      )
    );
  END LOOP;

  v_order_number := 'SM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.orders (
    order_number,
    buyer_id,
    status,
    total_amount,
    delivery_address,
    delivery_phone,
    checkout_idempotency_key,
    checkout_request_hash
  )
  VALUES (
    v_order_number,
    v_buyer_id,
    'pending',
    v_total,
    trim(p_delivery_address),
    trim(p_delivery_phone),
    p_checkout_idempotency_key,
    v_request_hash
  )
  RETURNING id INTO v_order_id;

  -- Use the exact same immutable price/commission snapshot used for total.
  FOR v_item IN
    SELECT *
    FROM jsonb_to_recordset(v_priced_items) AS x(
      product_id bigint,
      product_name text,
      seller_id uuid,
      quantity integer,
      unit_price numeric,
      original_unit_price numeric,
      discount_amount numeric,
      gross_amount numeric,
      commission_rate numeric,
      commission_amount numeric,
      seller_amount numeric
    )
    ORDER BY product_id
  LOOP
    INSERT INTO public.order_items (
      order_id,
      product_id,
      seller_id,
      product_name,
      quantity,
      unit_price,
      original_unit_price,
      discount_amount,
      gross_amount,
      commission_rate,
      commission_amount,
      seller_amount
    )
    VALUES (
      v_order_id,
      v_item.product_id,
      v_item.seller_id,
      v_item.product_name,
      v_item.quantity,
      v_item.unit_price,
      v_item.original_unit_price,
      v_item.discount_amount,
      v_item.gross_amount,
      v_item.commission_rate,
      v_item.commission_amount,
      v_item.seller_amount
    );

    UPDATE public.products
    SET stock = stock - v_item.quantity
    WHERE id = v_item.product_id
      AND stock >= v_item.quantity;

    GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
    IF v_rows_updated <> 1 THEN
      RAISE EXCEPTION 'Stock ya bidhaa % imebadilika. Tafadhali jaribu tena.', v_item.product_name;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_amount', v_total,
    'status', 'pending',
    'idempotent_replay', false
  );
END;
$function$;

-- Remove the legacy 3-argument entry point so clients cannot bypass the key.
REVOKE ALL ON FUNCTION public.create_marketplace_order(jsonb, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION IF EXISTS public.create_marketplace_order(jsonb, text, text);

REVOKE ALL ON FUNCTION public.create_marketplace_order(jsonb, text, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_marketplace_order(jsonb, text, text, uuid)
  TO authenticated, service_role;
