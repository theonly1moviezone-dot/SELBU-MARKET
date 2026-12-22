import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDeliveryPin, validPinConfirmation } from "../src/lib/delivery-pin-input.ts";

const read = (path) => readFileSync(path, "utf8");
const sql = read("supabase/migrations/20261221170000_delivery_pin_account_security.sql");
const api = read("src/app/api/account/delivery-pin/route.ts");
const callback = read("src/app/api/account/delivery-pin/google/callback/route.ts");
const verification = read("src/lib/delivery-pin-verification.ts");

test("PINs require exactly six digits and matching confirmation, including leading zeroes", () => {
  for (const pin of ["", "12345", "1234567", "12345a", 123456, null]) assert.equal(isDeliveryPin(pin), false);
  assert.equal(validPinConfirmation("001234", "001234"), true);
  assert.equal(validPinConfirmation("001234", "001235"), false);
  assert.equal(validPinConfirmation("12345", "12345"), false);
});

test("database serializes changes, checks the old PIN, records failures and blocks historical reuse", () => {
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /extensions\.crypt\(p_current_pin,v_credential\.pin_hash\)/);
  assert.match(sql, /failed_attempts\+1>=5/);
  assert.match(sql, /interval '15 minutes'/);
  assert.match(sql, /buyer_delivery_pin_was_used_v1/);
  assert.match(sql, /extensions\.gen_salt\('bf',12\)/);
  assert.match(sql, /p_confirm_pin IS DISTINCT FROM p_pin/);
  assert.match(sql, /DROP FUNCTION public\.buyer_set_delivery_confirmation_pin_v1\(text,text\)/);
});

test("reset requires a consumed server-only grant bound to the verified user", () => {
  assert.match(sql, /token_hash=p_token_hash AND user_id=p_user AND expires_at>now\(\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.buyer_reset_delivery_pin_verified_v1\(uuid,text,text\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.buyer_reset_delivery_pin_verified_v1\(uuid,text,text\) TO service_role/);
  assert.match(api, /verifyOtp/);
  assert.match(api, /data\.user\?\.id !== user\.id/);
  assert.match(callback, /finishGooglePinVerification/);
  assert.match(callback, /issuePinResetGrant\(auth\.user\.id\)/);
  assert.match(verification, /randomBytes\(32\)/);
  assert.match(verification, /httpOnly: true/);
});

test("account authorization runs at request time behind Suspense", () => {
  const layout = read("src/app/account/layout.tsx");
  assert.match(layout, /<Suspense/);
  assert.match(layout, /await connection\(\);\s*await requireSignedInUser\(\)/);
});
