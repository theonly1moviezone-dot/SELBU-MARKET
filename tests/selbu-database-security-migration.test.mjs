import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(
  "supabase/migrations/20261209210000_restrict_non_api_security_definer_helpers.sql",
  "utf8"
);

test("order participant helper functions are not callable by guests", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.is_order_buyer\(uuid\) FROM PUBLIC, anon/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.is_order_seller\(uuid\) FROM PUBLIC, anon/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.is_order_buyer\(uuid\) TO authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.is_order_seller\(uuid\) TO authenticated/);
});

test("internal trigger and event-trigger functions are not exposed as browser RPCs", () => {
  for (const signature of [
    "public.rls_auto_enable()",
    "public.selbu_guard_product_listing()",
    "public.selbu_record_product_truthfulness_declaration()",
  ]) {
    assert.ok(migration.includes(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC, anon, authenticated`));
  }
});

test("public marketplace reads and the RLS admin helper are explicitly preserved", () => {
  assert.match(migration, /public product\/search\/pricing helpers and selbu_is_marketplace_admin\(\) remain/i);
  assert.doesNotMatch(migration, /REVOKE ALL ON FUNCTION public\.(?:search_selbu_marketplace_products|get_premium_showcase_products|get_selbu_product_customer_prices|selbu_is_marketplace_admin)/);
});
