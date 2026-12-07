import test from "node:test";
import assert from "node:assert/strict";
import { SELBU_FEATURES, isSelbuFeatureEnabled } from "../src/lib/feature-flags.ts";

test("all optional SELBU integrations default to disabled", () => {
  assert.deepEqual(Object.values(SELBU_FEATURES), Array(8).fill(false));
});
test("feature switches require the exact true value", () => {
  assert.equal(isSelbuFeatureEnabled("orderChat"), false);
  assert.equal(isSelbuFeatureEnabled("paymentGateway"), false);
});

import { readFile } from "node:fs/promises";
const buyerOrderPage = await readFile("src/app/orders/[id]/page.tsx", "utf8");
const sellerOrderPage = await readFile("src/app/seller/orders/page.tsx", "utf8");
const chatMigration = await readFile("supabase/migrations/20261207100000_secure_order_chat.sql", "utf8");

test("buyer and seller chat entry points remain hidden until the feature is enabled", () => {
  assert.match(buyerOrderPage, /SELBU_FEATURES\.orderChat &&/);
  assert.match(sellerOrderPage, /SELBU_FEATURES\.orderChat &&/);
});

test("order chat migration has valid dollar-quoted function bodies", () => {
  assert.match(chatMigration, /AS \$function\$[\s\S]*?\$function\$;/);
  assert.doesNotMatch(chatMigration, /AS \$\s*BEGIN/);
});
