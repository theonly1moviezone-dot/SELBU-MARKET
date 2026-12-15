import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const api = fs.readFileSync("src/app/api/orders/delivery-confirmation/route.ts", "utf8");
const page = fs.readFileSync("src/app/orders/[id]/page.tsx", "utf8");

test("delivery confirmation API authenticates and validates untrusted request bodies", () => {
  assert.match(api, /supabase\.auth\.getUser\(\)/);
  assert.match(api, /UUID_PATTERN\.test\(payload\.orderItemId\)/);
  assert.match(api, /\^\\d\{6\}\$/);
  assert.match(api, /return NextResponse\.json\(\{ error:/);
});

test("buyer PIN is configured and checked through server RPCs, not a browser-side status update", () => {
  assert.match(api, /buyer_set_delivery_confirmation_pin_v1/);
  assert.match(api, /buyer_confirm_order_item_delivery_with_pin_v1/);
  assert.doesNotMatch(page, /buyer_confirm_order_item_delivery["']/);
  assert.match(page, /serverVerified !== true/);
  assert.match(page, /crypto\.randomUUID\(\)/);
});

test("delivery PIN UI never presents local or offline state as server confirmation", () => {
  assert.match(page, /SELBU imethibitisha kupokea bidhaa/);
  assert.match(page, /uthibitisho utatumwa kwa SELBU/);
});
