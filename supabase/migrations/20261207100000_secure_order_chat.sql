-- SELBU MARKET: secure buyer/seller order chat.
-- Additive only. Does not alter financial balances or payment state.
BEGIN;

CREATE TABLE IF NOT EXISTS public.marketplace_order_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  last_message_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  closed_at timestamptz,
  closed_reason text
);

CREATE TABLE IF NOT EXISTS public.marketplace_order_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id uuid NOT NULL REFERENCES public.marketplace_order_chats(id) ON DELETE RESTRICT,
  sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message_type text NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text','system','payment_receipt')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 3000),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS marketplace_order_chat_messages_chat_created_idx
  ON public.marketplace_order_chat_messages(chat_id, created_at);

ALTER TABLE public.marketplace_order_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_order_chat_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_order_chats, public.marketplace_order_chat_messages
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marketplace_order_chats, public.marketplace_order_chat_messages TO authenticated;
GRANT INSERT ON public.marketplace_order_chat_messages TO authenticated;

DROP POLICY IF EXISTS "Order participants read their chats" ON public.marketplace_order_chats;
CREATE POLICY "Order participants read their chats"
ON public.marketplace_order_chats FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.id = marketplace_order_chats.order_item_id
      AND (o.buyer_id = (SELECT auth.uid()) OR oi.seller_id = (SELECT auth.uid()))
  )
);

DROP POLICY IF EXISTS "Order participants read chat messages" ON public.marketplace_order_chat_messages;
CREATE POLICY "Order participants read chat messages"
ON public.marketplace_order_chat_messages FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.marketplace_order_chats c
    JOIN public.order_items oi ON oi.id = c.order_item_id
    JOIN public.orders o ON o.id = oi.order_id
    WHERE c.id = marketplace_order_chat_messages.chat_id
      AND (o.buyer_id = (SELECT auth.uid()) OR oi.seller_id = (SELECT auth.uid()))
  )
);

DROP POLICY IF EXISTS "Participants send messages while chat is open" ON public.marketplace_order_chat_messages;
CREATE POLICY "Participants send messages while chat is open"
ON public.marketplace_order_chat_messages FOR INSERT TO authenticated
WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND message_type = 'text'
  AND EXISTS (
    SELECT 1
    FROM public.marketplace_order_chats c
    JOIN public.order_items oi ON oi.id = c.order_item_id
    JOIN public.orders o ON o.id = oi.order_id
    WHERE c.id = marketplace_order_chat_messages.chat_id
      AND c.closed_at IS NULL
      AND oi.status NOT IN ('delivered','cancelled','refunded','expired')
      AND o.status NOT IN ('delivered','cancelled','refunded','expired')
      AND (o.buyer_id = (SELECT auth.uid()) OR oi.seller_id = (SELECT auth.uid()))
  )
);

CREATE OR REPLACE FUNCTION public.selbu_order_chat_touch_message_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.marketplace_order_chats
  SET last_message_at = NEW.created_at
  WHERE id = NEW.chat_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.selbu_order_chat_touch_message_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS selbu_order_chat_touch_message ON public.marketplace_order_chat_messages;
CREATE TRIGGER selbu_order_chat_touch_message
AFTER INSERT ON public.marketplace_order_chat_messages
FOR EACH ROW EXECUTE FUNCTION public.selbu_order_chat_touch_message_v1();

CREATE OR REPLACE FUNCTION public.selbu_order_chat_close_on_terminal_status_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('delivered','cancelled','refunded','expired')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.marketplace_order_chats
    SET closed_at = COALESCE(closed_at, pg_catalog.now()),
        closed_reason = COALESCE(closed_reason, 'order_item_' || NEW.status)
    WHERE order_item_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.selbu_order_chat_close_on_terminal_status_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS selbu_order_chat_close_on_terminal_status ON public.order_items;
CREATE TRIGGER selbu_order_chat_close_on_terminal_status
AFTER UPDATE OF status ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.selbu_order_chat_close_on_terminal_status_v1();

CREATE OR REPLACE FUNCTION public.selbu_order_chat_create_for_item_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_chat_id uuid;
  v_order_number text;
  v_total numeric;
BEGIN
  INSERT INTO public.marketplace_order_chats(order_item_id)
  VALUES (NEW.id)
  ON CONFLICT (order_item_id) DO NOTHING
  RETURNING id INTO v_chat_id;

  IF v_chat_id IS NULL THEN
    SELECT id INTO v_chat_id FROM public.marketplace_order_chats WHERE order_item_id = NEW.id;
  END IF;

  SELECT o.order_number, COALESCE(NEW.gross_amount, NEW.unit_price * NEW.quantity)
  INTO v_order_number, v_total
  FROM public.orders o WHERE o.id = NEW.order_id;

  INSERT INTO public.marketplace_order_chat_messages(chat_id, sender_id, message_type, body)
  VALUES (
    v_chat_id, NULL, 'system',
    'SELBU MARKET • Muhtasari rasmi wa oda: ' || COALESCE(v_order_number, '—') ||
    E'\nBidhaa: ' || NEW.product_name ||
    E'\nIdadi: ' || NEW.quantity::text ||
    E'\nJumla ya bidhaa: TZS ' || COALESCE(v_total, 0)::text ||
    E'\nTumia mazungumzo haya kwa mawasiliano yanayohusu oda hii pekee.'
  )
  ON CONFLICT DO NOTHING;

  IF NEW.status IN ('delivered','cancelled','refunded','expired') THEN
    UPDATE public.marketplace_order_chats
    SET closed_at = pg_catalog.now(), closed_reason = 'item_already_terminal'
    WHERE id = v_chat_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.selbu_order_chat_create_for_item_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS selbu_order_chat_create_for_item ON public.order_items;
CREATE TRIGGER selbu_order_chat_create_for_item
AFTER INSERT ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.selbu_order_chat_create_for_item_v1();

-- Backfill one private chat and official order summary for every existing line.
INSERT INTO public.marketplace_order_chats(order_item_id)
SELECT oi.id
FROM public.order_items oi
ON CONFLICT (order_item_id) DO NOTHING;

INSERT INTO public.marketplace_order_chat_messages(chat_id, sender_id, message_type, body)
SELECT c.id, NULL, 'system',
  'SELBU MARKET • Muhtasari rasmi wa oda: ' || COALESCE(o.order_number, '—') ||
  E'\nBidhaa: ' || oi.product_name ||
  E'\nIdadi: ' || oi.quantity::text ||
  E'\nJumla ya bidhaa: TZS ' || COALESCE(oi.gross_amount, oi.unit_price * oi.quantity, 0)::text ||
  E'\nTumia mazungumzo haya kwa mawasiliano yanayohusu oda hii pekee.'
FROM public.marketplace_order_chats c
JOIN public.order_items oi ON oi.id = c.order_item_id
JOIN public.orders o ON o.id = oi.order_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.marketplace_order_chat_messages m
  WHERE m.chat_id = c.id AND m.message_type = 'system'
);

CREATE OR REPLACE FUNCTION public.selbu_order_chat_add_verified_receipt_message_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.marketplace_order_chat_messages(chat_id, sender_id, message_type, body)
  SELECT c.id, NULL, 'payment_receipt',
    'SELBU MARKET • Risiti rasmi: malipo ya oda ' || NEW.order_number ||
    ' yamethibitishwa. Kiasi: ' || NEW.currency || ' ' || NEW.amount_paid::text ||
    '. Namba ya risiti: ' || NEW.receipt_number ||
    '. Taarifa hii imetolewa baada ya risiti ya malipo kuthibitishwa na mfumo.'
  FROM public.marketplace_order_chats c
  JOIN public.order_items oi ON oi.id = c.order_item_id
  WHERE oi.order_id = NEW.order_id
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.selbu_order_chat_add_verified_receipt_message_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS selbu_order_chat_verified_receipt_message ON public.marketplace_payment_receipts;
CREATE TRIGGER selbu_order_chat_verified_receipt_message
AFTER INSERT ON public.marketplace_payment_receipts
FOR EACH ROW EXECUTE FUNCTION public.selbu_order_chat_add_verified_receipt_message_v1();

-- Backfill official payment receipt messages for verified receipts already present.
INSERT INTO public.marketplace_order_chat_messages(chat_id, sender_id, message_type, body)
SELECT c.id, NULL, 'payment_receipt',
  'SELBU MARKET • Risiti rasmi: malipo ya oda ' || pr.order_number ||
  ' yamethibitishwa. Kiasi: ' || pr.currency || ' ' || pr.amount_paid::text ||
  '. Namba ya risiti: ' || pr.receipt_number ||
  '. Taarifa hii imetolewa baada ya risiti ya malipo kuthibitishwa na mfumo.'
FROM public.marketplace_order_chats c
JOIN public.order_items oi ON oi.id = c.order_item_id
JOIN public.marketplace_payment_receipts pr ON pr.order_id = oi.order_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.marketplace_order_chat_messages m
  WHERE m.chat_id = c.id AND m.message_type = 'payment_receipt'
);

CREATE OR REPLACE FUNCTION public.selbu_order_chat_close_on_terminal_order_status_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF NEW.status IN ('delivered','cancelled','refunded','expired')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.marketplace_order_chats c
    SET closed_at = COALESCE(c.closed_at, pg_catalog.now()),
        closed_reason = COALESCE(c.closed_reason, 'order_' || NEW.status)
    FROM public.order_items oi
    WHERE oi.id = c.order_item_id AND oi.order_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.selbu_order_chat_close_on_terminal_order_status_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS selbu_order_chat_close_on_terminal_order_status ON public.orders;
CREATE TRIGGER selbu_order_chat_close_on_terminal_order_status
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.selbu_order_chat_close_on_terminal_order_status_v1();

COMMIT;
