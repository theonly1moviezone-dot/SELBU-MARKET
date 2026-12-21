import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const buyerOrders = fs.readFileSync("src/app/orders/page.tsx", "utf8");
const orderDetails = fs.readFileSync("src/app/orders/[id]/page.tsx", "utf8");
const cancellationPanel = fs.readFileSync("src/components/orders/OrderCancellationPanel.tsx", "utf8");
const sellerOrders = fs.readFileSync("src/app/seller/orders/page.tsx", "utf8");

test("buyer order cards link to order details and the dedicated cancellation section", () => {
  assert.match(buyerOrders, /CANCEL ORDER/);
  assert.match(buyerOrders, /\/orders\/\$\{order\.id\}#order-cancellation/);
  assert.match(cancellationPanel, /id="order-cancellation"/);
});

test("receipt confirmation requires an explicit second confirmation step", () => {
  assert.match(orderDetails, /Confirm Product Received/);
  assert.match(orderDetails, /CONFIRM RECEIPT/);
  assert.match(orderDetails, /GO BACK/);
  assert.match(orderDetails, /role="dialog" aria-modal="true"/);
  assert.match(orderDetails, /buyer_confirm_order_item_delivery/);
});

test("receipt confirmation is not represented as a wallet transfer or payment release", () => {
  assert.match(orderDetails, /Hauahidi wala kuanzisha uhamisho wa fedha/);
  assert.doesNotMatch(orderDetails, /CONFIRM PAYMENT/);
  assert.doesNotMatch(orderDetails, /release.*wallet/i);
});

test("receipt action is only presented for shipped order items", () => {
  assert.match(orderDetails, /item\.status === "shipped"/);
  assert.match(orderDetails, /setPendingReceiptItemId\(item\.id\)/);
});

test("cancellation remains a server-validated request and explicitly does not promise an automatic refund", () => {
  assert.match(cancellationPanel, /submit_order_cancellation_request/);
  assert.match(cancellationPanel, /Hakuna fedha zitakazokatwa au kurejeshwa kiotomatiki hapa/);
  assert.match(cancellationPanel, /Refund itaonekana imekamilika tu baada ya uthibitisho wa payment provider/);
});

test("seller order actions remain scoped to seller RPCs and do not expose buyer receipt controls", () => {
  assert.match(sellerOrders, /seller_update_order_item_status/);
  assert.match(sellerOrders, /seller_get_order_fulfillment_details/);
  assert.doesNotMatch(sellerOrders, /buyer_confirm_order_item_delivery/);
});
