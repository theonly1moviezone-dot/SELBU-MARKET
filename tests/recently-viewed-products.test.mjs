import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const migration = new URL("../supabase/migrations/20261222180000_buyer_recently_viewed_products.sql", import.meta.url);
const client = new URL("../src/components/products/ProductDetailsClient.tsx", import.meta.url);
const page = new URL("../src/app/account/recently-viewed/page.tsx", import.meta.url);
const layout = new URL("../src/app/account/recently-viewed/layout.tsx", import.meta.url);
const accountMenu = new URL("../src/app/account/AccountClient.tsx", import.meta.url);
test("recent views are unique per buyer/product and cascade on account or product deletion", async () => {
 const sql=await readFile(migration,"utf8");
 assert.match(sql,/PRIMARY KEY \(user_id, product_id\)/);
 assert.match(sql,/REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
 assert.match(sql,/REFERENCES public\.products\(id\) ON DELETE CASCADE/);
 assert.match(sql,/user_id, viewed_at DESC/);
 assert.match(sql,/LIMIT 50/);
 assert.match(sql,/SET search_path TO 'pg_catalog', 'public', 'pg_temp'/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.prune_buyer_recently_viewed_products_v1\(\) FROM PUBLIC, anon, authenticated/);
});
test("recent views are account-private and only accept available approved products", async () => {
 const sql=await readFile(migration,"utf8");
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/); assert.match(sql,/FORCE ROW LEVEL SECURITY/);
 assert.match(sql,/REVOKE ALL ON TABLE public\.buyer_recently_viewed_products FROM PUBLIC, anon/);
 assert.match(sql,/auth\.uid\(\) = user_id/); assert.match(sql,/p\.is_active IS TRUE/);
 assert.match(sql,/p\.status = 'active'/); assert.match(sql,/p\.moderation_status = 'approved'/);
 assert.match(sql,/COALESCE\(p\.stock, 0\) > 0/);
});
test("product views sync only for authenticated users and deduplicate", async () => {
 const source=await readFile(client,"utf8");
 assert.match(source,/buyer_recently_viewed_products/); assert.match(source,/useAuth/);
 assert.match(source,/onConflict: "user_id,product_id"/); assert.match(source,/if \(!userId \|\| !Number\.isSafeInteger\(viewedProductId\)/);
});
test("history page scopes reads to the current buyer and hides unavailable products", async () => {
 const source=await readFile(page,"utf8");
 const guard=await readFile(layout,"utf8");
 assert.match(guard,/requireBuyerRole/); assert.match(source,/buyer_recently_viewed_products/);
 assert.match(source,/\.eq\("user_id",user\.id\)/); assert.match(source,/\.order\("viewed_at",\{ascending:false\}\)/);
 assert.match(source,/\.eq\("moderation_status","approved"\)/);
 const menu=await readFile(accountMenu,"utf8");
 assert.match(menu,/\/account\/recently-viewed/);
});
