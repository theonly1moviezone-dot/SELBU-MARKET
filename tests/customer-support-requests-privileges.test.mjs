import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const path = new URL("../supabase/migrations/20261215160000_customer_support_requests_least_privilege.sql", import.meta.url);

test("customer support table forces RLS and grants no direct anonymous access", async () => {
  const sql = await readFile(path, "utf8");
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.customer_support_requests FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /ALTER TABLE public\.customer_support_requests ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.customer_support_requests FORCE ROW LEVEL SECURITY/);
  assert.deepEqual(sql.match(/^GRANT\b.*;$/gim), ["GRANT SELECT, INSERT ON TABLE public.customer_support_requests TO authenticated;"]);
});

test("customer support client mutation privileges remain revoked", async () => {
  const sql = await readFile(path, "utf8");
  assert.match(sql, /REVOKE ALL PRIVILEGES \(%I\) ON TABLE public\.customer_support_requests FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /No client UPDATE\/DELETE\/TRUNCATE\/REFERENCES\/TRIGGER/);
  assert.doesNotMatch(sql, /GRANT (?:UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER)/i);
});
