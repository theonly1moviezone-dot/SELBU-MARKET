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

test("public marketplace search and showcase RPCs remain public while seller-price helpers are restricted", () => {
  assert.match(migration, /public product\/search\/pricing helpers and selbu_is_marketplace_admin\(\) remain/i);
  assert.doesNotMatch(migration, /REVOKE ALL ON FUNCTION public\.(?:search_selbu_marketplace_products|get_premium_showcase_products|selbu_is_marketplace_admin)/);
});

test("public product pricing RPC returns customer prices only and locks the seller-price helper", () => {
  const publicPricing = fs.readFileSync(
    "supabase/migrations/20261223051126_public_product_customer_prices.sql",
    "utf8"
  );
  assert.match(publicPricing, /RETURNS TABLE \(\s*product_id bigint,\s*customer_price numeric,\s*original_customer_price numeric/s);
  assert.match(publicPricing, /REVOKE ALL ON FUNCTION public\.get_selbu_product_customer_prices\(bigint\)\s+FROM PUBLIC, anon, authenticated/s);
  assert.match(publicPricing, /GRANT EXECUTE ON FUNCTION public\.get_selbu_product_customer_prices\(bigint\)\s+TO service_role/s);
  assert.match(publicPricing, /GRANT EXECUTE ON FUNCTION public\.get_selbu_public_product_customer_prices\(bigint\)\s+TO anon, authenticated, service_role/s);
});

test("public pricing callers use the narrow customer-price RPC", () => {
  for (const path of [
    "src/lib/seo-server.ts",
    "src/components/seller/PremiumShowcase.tsx",
    "src/lib/ai/agent-tools.ts",
  ]) {
    const source = fs.readFileSync(path, "utf8");
    assert.match(source, /get_selbu_public_product_customer_prices/);
    assert.doesNotMatch(source, /get_selbu_product_customer_prices/);
  }
});
