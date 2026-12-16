import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const migration=fs.readFileSync("supabase/migrations/20261216110000_delivery_pin_status.sql","utf8");
const route=fs.readFileSync("src/app/api/orders/delivery-confirmation/route.ts","utf8");
const ui=fs.readFileSync("src/components/orders/OrderConfirmationPinManager.tsx","utf8");
const seller=fs.readFileSync("src/app/seller/orders/page.tsx","utf8");
test("PIN status is scoped to the authenticated user and never returns a hash",()=>{assert.match(migration,/auth\.uid\(\)/);assert.match(migration,/is_set/);assert.doesNotMatch(migration,/pin_hash.*RETURN|RETURN.*pin_hash/i);assert.match(route,/buyer_get_delivery_confirmation_pin_status_v1/);assert.match(ui,/Hali: Bado hujaweka PIN/);});
test("seller GPS rendering narrows nullable location before reading coordinates",()=>{assert.match(seller,/const gps = deliveryDetails\[item\.id\]\.location/);assert.match(seller,/gps\.latitude\.toFixed/);});
