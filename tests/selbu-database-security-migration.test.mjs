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
  assert.ok(publicPricing.includes("REVOKE ALL ON FUNCTION public.get_selbu_product_customer_prices(bigint[])"));
  assert.ok(publicPricing.includes("GRANT EXECUTE ON FUNCTION public.get_selbu_product_customer_prices(bigint[])"));
  assert.ok(publicPricing.includes("GRANT EXECUTE ON FUNCTION public.get_selbu_public_product_customer_prices(bigint[])"));
});

test("public pricing callers use the narrow customer-price RPC", () => {
  for (const path of [
    "src/lib/seo-server.ts",
    "src/lib/ai/agent-tools.ts",
  ]) {
    const source = fs.readFileSync(path, "utf8");
    assert.match(source, /get_selbu_public_product_customer_prices/);
    assert.doesNotMatch(source, /get_selbu_product_customer_prices/);
  }

  const showcase = fs.readFileSync("src/components/seller/PremiumShowcase.tsx", "utf8");
  assert.match(showcase, /get_selbu_public_premium_showcase_products/);
  assert.doesNotMatch(showcase, /get_premium_showcase_products/);
});


test("public marketplace search wrappers never return seller-side price fields", () => {
  const publicSearch = fs.readFileSync(
    "supabase/migrations/20261223120000_public_search_pricing_and_ai_rate_limit_hardening.sql",
    "utf8"
  );
  assert.match(publicSearch, /RETURNS TABLE \([\s\S]*?customer_price numeric,[\s\S]*?original_customer_price numeric,[\s\S]*?total_count bigint/s);
  assert.match(publicSearch, /REVOKE ALL ON FUNCTION public\.search_selbu_marketplace_products\(/);
  assert.match(publicSearch, /REVOKE ALL ON FUNCTION public\.search_selbu_marketplace_products_v2\(/);
  assert.match(publicSearch, /GRANT EXECUTE ON FUNCTION public\.search_selbu_public_marketplace_products_v1\([\s\S]*?TO anon, authenticated, service_role/s);
  assert.match(publicSearch, /GRANT EXECUTE ON FUNCTION public\.search_selbu_public_marketplace_products_v2\([\s\S]*?TO anon, authenticated, service_role/s);
});

test("anonymous clients cannot directly consume the shared SELBU AI database quota", () => {
  const hardening = fs.readFileSync(
    "supabase/migrations/20261223120000_public_search_pricing_and_ai_rate_limit_hardening.sql",
    "utf8"
  );
  assert.match(hardening, /REVOKE ALL ON FUNCTION public\.selbu_ai_rate_limit_v1\(integer,integer\)[\s\S]*?FROM PUBLIC, anon/s);
  assert.match(hardening, /GRANT EXECUTE ON FUNCTION public\.selbu_ai_rate_limit_v1\(integer,integer\)[\s\S]*?TO authenticated, service_role/s);
  const route = fs.readFileSync("src/app/api/ai/chat/route.ts", "utf8");
  assert.match(route, /if \(!authenticatedUser\) \{[\s\S]*?checkLocalAiRateLimit\(request, null, aiRateLimit, aiRateWindowSeconds\)/s);
  assert.match(route, /else \{[\s\S]*?supabase\.rpc\([\s\S]*?"selbu_ai_rate_limit_v1"/s);
});

test("browser shop and SELBU AI use only the public customer-price search wrappers", () => {
  const shop = fs.readFileSync("src/app/shop/ShopPageClient.tsx", "utf8");
  const agent = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
  assert.match(shop, /search_selbu_public_marketplace_products_v2/);
  assert.match(agent, /search_selbu_public_marketplace_products_v1/);
  assert.doesNotMatch(shop, /search_selbu_marketplace_products_v2/);
  assert.doesNotMatch(agent, /rpc\("search_selbu_marketplace_products"/);
  assert.doesNotMatch(shop, /product\.(?:price|offer_price|original_price)\b/);
});


test("public Premium Showcase does not expose the legacy seller-price column", () => {
  const showcaseMigration = fs.readFileSync(
    "supabase/migrations/20261223133000_public_premium_showcase_customer_pricing.sql",
    "utf8"
  );
  const component = fs.readFileSync("src/components/seller/PremiumShowcase.tsx", "utf8");
  assert.match(showcaseMigration, /RETURNS TABLE \([\s\S]*?customer_price numeric,[\s\S]*?original_customer_price numeric/s);
  assert.match(showcaseMigration, /REVOKE ALL ON FUNCTION public\.get_premium_showcase_products\(integer\)[\s\S]*?FROM PUBLIC, anon, authenticated/s);
  assert.match(showcaseMigration, /GRANT EXECUTE ON FUNCTION public\.get_premium_showcase_products\(integer\)[\s\S]*?TO service_role/s);
  assert.match(showcaseMigration, /GRANT EXECUTE ON FUNCTION public\.get_selbu_public_premium_showcase_products\(integer\)[\s\S]*?TO anon, authenticated, service_role/s);
  assert.match(component, /get_selbu_public_premium_showcase_products/);
  assert.doesNotMatch(component, /get_premium_showcase_products/);
  assert.doesNotMatch(component, /product\.price\b/);
});
