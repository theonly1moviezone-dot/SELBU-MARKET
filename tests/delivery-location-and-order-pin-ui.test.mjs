import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const manager = fs.readFileSync("src/components/orders/OrderConfirmationPinManager.tsx", "utf8");
const addresses = fs.readFileSync("src/app/account/addresses/page.tsx", "utf8");
const security = fs.readFileSync("src/app/account/security/page.tsx", "utf8");
const buyerOrder = fs.readFileSync("src/app/orders/[id]/page.tsx", "utf8");
const sellerOrders = fs.readFileSync("src/app/seller/orders/page.tsx", "utf8");

test("buyer can set or update a separate order confirmation PIN through the authenticated server route", () => {
  assert.match(manager, /action: "set_pin"/);
  assert.match(manager, /currentPin: status\?\.is_set \? oldPin : null/);
  assert.match(manager, /validPinConfirmation\(newPin, confirmPin\)/);
  assert.match(manager, /cache: "no-store"/);
  assert.doesNotMatch(manager, /localStorage|sessionStorage|indexedDB/i);
  assert.match(addresses, /OrderConfirmationPinManager/);
  assert.match(security, /OrderConfirmationPinManager/);
});

test("buyer GPS sharing is explicit, order-scoped, and can be stopped", () => {
  assert.match(buyerOrder, /navigator\.geolocation\.getCurrentPosition/);
  assert.match(buyerOrder, /buyer_set_delivery_live_location_v1/);
  assert.match(buyerOrder, /buyer_stop_delivery_live_location_v1/);
});

test("seller GPS access uses the order-scoped seller RPC and displays unavailable state", () => {
  assert.match(sellerOrders, /seller_get_delivery_live_location_v1/);
  assert.match(sellerOrders, /GPS haijashirikiwa kwa oda hii/);
  assert.match(sellerOrders, /google\.com\/maps\?q=/);
});
