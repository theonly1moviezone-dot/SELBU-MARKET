-- Private, per-order-item live location and opaque public tracking capabilities.
CREATE TABLE public.delivery_live_locations (
  order_item_id uuid PRIMARY KEY REFERENCES public.order_items(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m double precision CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 100000),
  sharing_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz
);
ALTER TABLE public.delivery_live_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delivery_live_locations FROM PUBLIC, anon, authenticated;

CREATE TABLE public.delivery_tracking_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  include_location boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
ALTER TABLE public.delivery_tracking_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delivery_tracking_tokens FROM PUBLIC, anon, authenticated;

CREATE TABLE public.delivery_tracking_access_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tracking_token_id uuid REFERENCES public.delivery_tracking_tokens(id) ON DELETE SET NULL,
  accessed_at timestamptz NOT NULL DEFAULT now(),
  outcome text NOT NULL CHECK (outcome IN ('success','invalid','expired','revoked','rate_limited')),
  request_fingerprint text
);
ALTER TABLE public.delivery_tracking_access_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delivery_tracking_access_logs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.buyer_set_delivery_live_location_v1(
  p_order_item_id uuid, p_latitude double precision, p_longitude double precision, p_accuracy_m double precision DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
DECLARE v_user uuid := auth.uid(); v_seller uuid; v_status text; v_order_status text;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180
     OR (p_accuracy_m IS NOT NULL AND p_accuracy_m NOT BETWEEN 0 AND 100000) THEN
    RAISE EXCEPTION 'Invalid location';
  END IF;
  SELECT oi.seller_id, oi.status, o.status INTO v_seller,v_status,v_order_status
  FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
  WHERE oi.id=p_order_item_id AND o.buyer_id=v_user FOR UPDATE OF oi;
  IF NOT FOUND OR v_status NOT IN ('processing','shipped') OR v_order_status NOT IN ('paid','processing','shipped') THEN
    RAISE EXCEPTION 'Delivery location sharing is unavailable for this order item';
  END IF;
  INSERT INTO public.delivery_live_locations(order_item_id,buyer_id,seller_id,latitude,longitude,accuracy_m,sharing_started_at,updated_at,stopped_at)
  VALUES(p_order_item_id,v_user,v_seller,p_latitude,p_longitude,p_accuracy_m,now(),now(),NULL)
  ON CONFLICT(order_item_id) DO UPDATE SET latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,
    accuracy_m=EXCLUDED.accuracy_m,updated_at=now(),stopped_at=NULL;
  RETURN jsonb_build_object('success',true,'updated_at',now());
END;
$$;

CREATE OR REPLACE FUNCTION public.buyer_stop_delivery_live_location_v1(p_order_item_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  UPDATE public.delivery_live_locations l SET stopped_at=now(),updated_at=now()
  WHERE l.order_item_id=p_order_item_id AND l.buyer_id=auth.uid() AND l.stopped_at IS NULL;
  RETURN jsonb_build_object('success',true);
END;
$$;

CREATE OR REPLACE FUNCTION public.seller_get_delivery_live_location_v1(p_order_item_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT jsonb_build_object('latitude',l.latitude,'longitude',l.longitude,'accuracy_m',l.accuracy_m,
    'updated_at',l.updated_at,'sharing_stopped',l.stopped_at IS NOT NULL,
    'stale',l.updated_at < now()-interval '5 minutes')
  INTO v_result
  FROM public.delivery_live_locations l
  JOIN public.order_items oi ON oi.id=l.order_item_id
  JOIN public.orders o ON o.id=oi.order_id
  WHERE l.order_item_id=p_order_item_id AND oi.seller_id=auth.uid()
    AND l.seller_id=auth.uid() AND o.status IN ('paid','processing','shipped')
    AND oi.status IN ('processing','shipped');
  IF v_result IS NULL THEN RETURN jsonb_build_object('available',false); END IF;
  RETURN jsonb_build_object('available',true,'location',v_result);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_delivery_tracking_token_v1(
  p_order_item_id uuid, p_token_hash text, p_expires_at timestamptz, p_include_location boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
DECLARE v_user uuid := auth.uid(); v_token_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_token_hash !~ '^[0-9a-f]{64}$' OR p_expires_at <= now()
     OR p_expires_at > now()+interval '7 days' THEN RAISE EXCEPTION 'Invalid tracking token request'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
    WHERE oi.id=p_order_item_id AND (o.buyer_id=v_user OR oi.seller_id=v_user)
      AND oi.status IN ('processing','shipped') AND o.status IN ('paid','processing','shipped')
  ) THEN RAISE EXCEPTION 'Not authorized to create tracking link'; END IF;
  INSERT INTO public.delivery_tracking_tokens(order_item_id,token_hash,created_by,expires_at,include_location)
  VALUES(p_order_item_id,p_token_hash,v_user,p_expires_at,p_include_location) RETURNING id INTO v_token_id;
  RETURN jsonb_build_object('success',true,'tracking_token_id',v_token_id,'expires_at',p_expires_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_delivery_tracking_token_v1(p_token_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  UPDATE public.delivery_tracking_tokens t SET revoked_at=now()
  WHERE t.id=p_token_id AND t.revoked_at IS NULL AND EXISTS (
    SELECT 1 FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
    WHERE oi.id=t.order_item_id AND (o.buyer_id=auth.uid() OR oi.seller_id=auth.uid())
  );
  RETURN jsonb_build_object('success',true);
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_public_delivery_tracking_v1(p_token_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
DECLARE v_token public.delivery_tracking_tokens%ROWTYPE; v_result jsonb;
BEGIN
  IF p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('available',false,'reason','invalid');
  END IF;
  SELECT * INTO v_token FROM public.delivery_tracking_tokens WHERE token_hash=p_token_hash;
  IF NOT FOUND THEN RETURN jsonb_build_object('available',false,'reason','invalid'); END IF;
  IF v_token.revoked_at IS NOT NULL THEN
    INSERT INTO public.delivery_tracking_access_logs(tracking_token_id,outcome) VALUES(v_token.id,'revoked');
    RETURN jsonb_build_object('available',false,'reason','revoked');
  END IF;
  IF v_token.expires_at <= now() THEN
    INSERT INTO public.delivery_tracking_access_logs(tracking_token_id,outcome) VALUES(v_token.id,'expired');
    RETURN jsonb_build_object('available',false,'reason','expired');
  END IF;
  SELECT jsonb_build_object(
    'available',true,'product_name',oi.product_name,'status',oi.status,
    'shipped_at',oi.shipped_at,'delivered_at',oi.delivered_at,
    'location',CASE WHEN v_token.include_location AND l.stopped_at IS NULL
      AND l.updated_at >= now()-interval '30 minutes'
      THEN jsonb_build_object('latitude',l.latitude,'longitude',l.longitude,'updated_at',l.updated_at)
      ELSE NULL END
  ) INTO v_result
  FROM public.order_items oi LEFT JOIN public.delivery_live_locations l ON l.order_item_id=oi.id
  JOIN public.orders o ON o.id=oi.order_id
  WHERE oi.id=v_token.order_item_id AND o.status NOT IN ('cancelled','refunded','expired');
  IF v_result IS NULL THEN RETURN jsonb_build_object('available',false,'reason','unavailable'); END IF;
  INSERT INTO public.delivery_tracking_access_logs(tracking_token_id,outcome) VALUES(v_token.id,'success');
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.buyer_set_delivery_live_location_v1(uuid,double precision,double precision,double precision) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.buyer_stop_delivery_live_location_v1(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.seller_get_delivery_live_location_v1(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.create_delivery_tracking_token_v1(uuid,text,timestamptz,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.revoke_delivery_tracking_token_v1(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.resolve_public_delivery_tracking_v1(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.buyer_set_delivery_live_location_v1(uuid,double precision,double precision,double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION public.buyer_stop_delivery_live_location_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.seller_get_delivery_live_location_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_delivery_tracking_token_v1(uuid,text,timestamptz,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_delivery_tracking_token_v1(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_public_delivery_tracking_v1(text) TO service_role;
