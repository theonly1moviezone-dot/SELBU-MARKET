import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("SEO routes keep local/test environments out of search indexes", async () => {
  const config = await read("../src/lib/site-config.ts");
  const robots = await read("../src/app/robots.ts");
  assert.match(config, /NEXT_PUBLIC_SITE_URL/);
  assert.match(config, /export function isPublicIndexingEnabled/);
  assert.match(config, /url\.hostname !== "localhost"/);
  assert.match(config, /export function publicIndexingRobots/);
  assert.match(config, /index: false, follow: true/);
  assert.match(robots, /disallow: "\/"/);
});

test("robots excludes private and transactional workspaces", async () => {
  const robots = await read("../src/app/robots.ts");
  for (const route of ["/api/", "/account/", "/admin/", "/customer-care/", "/seller/", "/checkout", "/cart", "/orders/"]) {
    assert.ok(robots.includes(route), `Missing robots exclusion for ${route}`);
  }
});

test("product SEO only reads active, approved, in-stock public products", async () => {
  const source = await read("../src/lib/seo-server.ts");
  for (const filter of [".eq(\"is_active\", true)", ".eq(\"status\", \"active\")", ".eq(\"moderation_status\", \"approved\")", ".gt(\"stock\", 0)", ".is(\"archived_at\", null)"]) {
    assert.ok(source.includes(filter), `Missing public visibility filter: ${filter}`);
  }
  assert.match(source, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(source, /get_selbu_public_product_customer_prices/);
  assert.doesNotMatch(source, /effective_seller_price/);
});

test("all public routes use the shared domain-gated robots policy", async () => {
  const [home, shop, services, product, config] = await Promise.all([
    read("../src/app/page.tsx"),
    read("../src/app/shop/page.tsx"),
    read("../src/app/services/page.tsx"),
    read("../src/app/products/[id]/page.tsx"),
    read("../src/lib/site-config.ts"),
  ]);
  for (const [name, source] of [["home", home], ["shop", shop], ["services", services], ["product", product]]) {
    assert.match(source, /publicIndexingRobots\(\)/, `${name} must use the shared domain gate`);
    assert.doesNotMatch(source, /robots:\s*\{\s*index:\s*true/, `${name} must not bypass the domain gate`);
  }
  assert.match(config, /if \(!isPublicIndexingEnabled\(\)\) return \{ index: false, follow: true \}/);
});

test("product pages publish server metadata and customer-facing Product offers only", async () => {
  const page = await read("../src/app/products/[id]/page.tsx");
  assert.match(page, /generateMetadata/);
  assert.match(page, /application\/ld\+json/);
  assert.match(page, /priceCurrency/);
  assert.match(page, /customer_price/);
  assert.doesNotMatch(page, /seller_price|effective_seller_price/);
});

test("interactive home, shop and services UIs remain behind server route wrappers", async () => {
  const [home, shop, services] = await Promise.all([
    read("../src/app/page.tsx"), read("../src/app/shop/page.tsx"), read("../src/app/services/page.tsx"),
  ]);
  assert.match(home, /HomePageClient/);
  assert.match(home, /SearchAction/);
  assert.match(shop, /ShopPageClient/);
  assert.match(shop, /alternates: \{ canonical: "\/shop" \}/);
  assert.match(services, /ServicesPageClient/);
  assert.match(services, /alternates: \{ canonical: "\/services" \}/);
});

test("language provider does not blank the page while restoring browser preference", async () => {
  const source = await read("../src/components/LanguageProvider.tsx");
  assert.doesNotMatch(source, /if \(!ready\) return null/);
  assert.match(source, /document\.documentElement\.lang = language/);
});

test("footer terms link resolves to a public, canonical terms page", async () => {
  const [home, terms] = await Promise.all([read("../src/app/HomePageClient.tsx"), read("../src/app/terms/page.tsx")]);
  assert.match(home, /href="\/terms"/);
  assert.match(terms, /alternates: \{ canonical: "\/terms" \}/);
  assert.match(terms, /Masharti ya Matumizi/);
  assert.match(terms, /sections\.map/);
  assert.match(terms, /href="\/help"/);
});
