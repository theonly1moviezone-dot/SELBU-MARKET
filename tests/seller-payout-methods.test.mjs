import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const page = await readFile(resolve(root, "src/app/seller/settings/payment-methods/page.tsx"), "utf8");
const schema = await readFile(resolve(root, "supabase/migrations/20261209141001_seller_payout_payment_methods.sql"), "utf8");
const validation = await readFile(resolve(root, "supabase/migrations/20261209141054_seller_payout_provider_validation.sql"), "utf8");
const providerChange = await readFile(resolve(root, "supabase/migrations/20261209141606_seller_payout_provider_change_validation.sql"), "utf8");
const auditVerification = await readFile(resolve(root, "supabase/migrations/20261210110000_seller_payment_method_audit_and_verification.sql"), "utf8");

test("seller payout destinations are encrypted and not directly readable through the Data API", () => {
  assert.match(schema, /account_number_ciphertext bytea NOT NULL/);
  assert.match(schema, /vault\.create_secret/);
  assert.match(schema, /extensions\.pgp_sym_encrypt/);
  assert.match(schema, /REVOKE ALL ON public\.seller_payment_methods FROM PUBLIC, anon, authenticated/);
  assert.match(schema, /ENABLE ROW LEVEL SECURITY/);
});

test("premium payout methods require an active verified subscription on the server", () => {
  assert.match(schema, /ps\.status = 'active'/);
  assert.match(schema, /ps\.expires_at > now\(\)/);
  assert.match(validation, /Unsupported Tanzania mobile money provider/);
  assert.match(validation, /Unsupported bank selection/);
  assert.match(validation, /An approved seller account is required/);
  assert.match(providerChange, /Enter the account number again when changing the provider or bank/);
});

test("seller UI supports all six Tanzanian mobile money providers and Premium bank/Lipa options", () => {
  for (const provider of ["mpesa", "airtel_money", "mixx_by_yas", "halopesa", "t_pesa", "azam_pesa"]) {
    assert.match(page, new RegExp(provider));
  }
  assert.match(page, /lipa_namba/);
  assert.match(page, /bank_account/);
  assert.match(page, /Canara Bank Tanzania/);
  assert.match(page, /Maendeleo Bank/);
  assert.match(page, /Premium pekee/);
  assert.match(page, /role="switch"/);
  assert.match(page, /aria-checked={saved.is_active}/);
});

test("seller UI only requests masked payout metadata and uses secure RPCs", () => {
  assert.match(page, /get_seller_payment_methods/);
  assert.match(page, /save_seller_payment_method/);
  assert.match(page, /set_seller_payment_method_state/);
  assert.match(page, /delete_seller_payment_method/);
  assert.match(page, /account_last4/);
  assert.doesNotMatch(page, /from\(["']seller_payment_methods["']\)/);
});

test("payout verification is pending by default and cannot be changed by authenticated sellers", () => {
  assert.match(auditVerification, /verification_status text NOT NULL DEFAULT 'pending'/);
  assert.match(auditVerification, /p_verification_status NOT IN \('pending', 'verified', 'rejected'\)/);
  assert.match(auditVerification, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(auditVerification, /GRANT EXECUTE ON FUNCTION private\.set_seller_payment_method_verification\(uuid,text\) TO service_role/);
  assert.match(page, /Inasubiri uthibitisho/);
  assert.match(page, /Imethibitishwa/);
});

test("payout metadata audit excludes encrypted account-number ciphertext and blocks client access", () => {
  assert.match(auditVerification, /seller_payment_method_audit/);
  assert.match(auditVerification, /ENABLE ROW LEVEL SECURITY/);
  assert.match(auditVerification, /REVOKE ALL ON public\.seller_payment_method_audit FROM PUBLIC, anon, authenticated/);
  assert.match(auditVerification, /account_last4/);
  assert.match(auditVerification, /CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'UPDATE' THEN 'updated' ELSE 'deleted' END/);
  assert.match(auditVerification, /An approved seller account is required/);
  assert.doesNotMatch(auditVerification, /account_number_ciphertext/);
});
