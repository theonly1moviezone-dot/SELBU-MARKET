import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile("supabase/migrations/20261207100000_secure_order_chat.sql", "utf8");
const page = await readFile("src/app/orders/chat/[itemId]/page.tsx", "utf8");
const buyer = await readFile("src/app/orders/[id]/page.tsx", "utf8");
const seller = await readFile("src/app/seller/orders/page.tsx", "utf8");

test("order chat is private to the buyer and seller assigned to the order item", () => {
  assert.match(migration, /o\.buyer_id = \(SELECT auth\.uid\(\)\) OR oi\.seller_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(migration, /sender_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(migration, /c\.closed_at IS NULL/);
});

test("order chat rejects messages after terminal fulfillment states", () => {
  assert.match(migration, /oi\.status NOT IN \('delivered','cancelled','refunded','expired'\)/);
  assert.match(migration, /selbu_order_chat_close_on_terminal_status_v1/);
});

test("official order summary and verified receipt messages are system generated", () => {
  assert.match(migration, /'Official SELBU message'/); // message content is system-owned in the chat UI
  assert.match(migration, /selbu_order_chat_create_for_item_v1/);
  assert.match(migration, /selbu_order_chat_add_verified_receipt_message_v1/);
  assert.match(migration, /AFTER INSERT ON public\.marketplace_payment_receipts/);
});

test("chat page sends only authenticated text messages and presents a closed state", () => {
  assert.match(page, /sender_id: user\.id/);
  assert.match(page, /message_type: "text"/);
  assert.match(page, /chat\?\.closed_at/);
  assert.match(page, /PIN, password, OTP/);
});

test("buyer and seller order surfaces link to the same item chat", () => {
  assert.match(buyer, /\/orders\/chat\//);
  assert.match(seller, /\/orders\/chat\//);
});
