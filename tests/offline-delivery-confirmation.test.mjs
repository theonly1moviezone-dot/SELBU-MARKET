import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const offline = fs.readFileSync("src/lib/offline-delivery-confirmation.ts", "utf8");
const page = fs.readFileSync("src/app/orders/[id]/page.tsx", "utf8");
const api = fs.readFileSync("src/app/api/orders/delivery-confirmation/route.ts", "utf8");

test("offline intent persistence contains only non-secret retry metadata", () => {
  assert.match(offline, /orderItemId: string/);
  assert.match(offline, /idempotencyKey: string/);
  const persistedType = offline.match(/export type DeliveryIntent = \{([\s\S]*?)\n\};/)?.[1] ?? "";\n  assert.ok(persistedType, "DeliveryIntent persistence type must remain explicit");\n  assert.doesNotMatch(persistedType, /\\bpin\\??\\s*:|pinHash|accessToken|refreshToken/i);
  assert.match(offline, /crypto\.randomUUID\(\)/);
});

test("offline retries use cross-tab locking and a recoverable lease fallback", () => {
  assert.match(offline, /navigator\.locks\?\.request/);
  assert.match(offline, /LOCK_STORE/);
  assert.match(offline, /expiresAt <= Date\.now\(\)/);
  assert.match(page, /withDeliverySyncLock/);
});

test("server confirmation still requires authenticated session, PIN and idempotency key", () => {
  assert.match(api, /supabase\.auth\.getUser\(\)/);
  assert.match(api, /payload\.pin/);
  assert.match(api, /payload\.idempotencyKey/);
  assert.match(api, /buyer_confirm_order_item_delivery_with_pin_v1/);
});

test("offline retry cannot declare delivery verified without the server verification response", () => {
  assert.match(page, /result\.serverVerified === true/);
  assert.match(page, /result\.data\?\.success === true/);
  assert.match(page, /removeDeliveryIntent\(intent\.orderItemId\)/);
});
