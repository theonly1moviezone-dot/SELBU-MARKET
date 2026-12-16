import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/20261215120000_buyer_delivery_confirmation_pin.sql", "utf8");

test("delivery PIN is salted and hashed in the database, never returned", () => {
  assert.match(sql, /crypt\(p_pin, extensions\.gen_salt\('bf', 12\)\)/);
  assert.match(sql, /pin_hash=EXCLUDED\.pin_hash/);
  assert.doesNotMatch(sql, /RETURNING\s+pin_hash/i);
});

test("PIN confirmation is authenticated, expires, rate limits and locks attempts", () => {
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /pin_expires_at <= now\(\)/);
  assert.match(sql, /failed_attempts \+ 1 >= 5/);
  assert.match(sql, /interval '15 minutes'/);
});

test("confirmation is idempotent and delegates to the established lifecycle RPC", () => {
  assert.match(sql, /UNIQUE \(buyer_id, idempotency_key\)/);
  assert.match(sql, /public\.buyer_confirm_order_item_delivery\(p_order_item_id\)/);
  assert.match(sql, /server_verified',true/);
});

test("legacy direct confirmation is revoked from browser roles", () => {
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.buyer_confirm_order_item_delivery\(uuid\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.buyer_confirm_order_item_delivery_with_pin_v1\(uuid,text,uuid\) TO authenticated/);
});
