import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../supabase/migrations/20261210100000_customer_care_contact_reveal_permission.sql", import.meta.url),
  "utf8",
);

test("Customer Care contact reveal is explicitly allowlisted", () => {
  assert.match(migration, /'reveal_order_contacts'/);
  assert.match(migration, /p_action NOT IN\s*\([\s\S]*?'lookup_order'[\s\S]*?'reveal_order_contacts'/);
});

test("contact reveal still requires authenticated AAL2 staff membership", () => {
  assert.match(migration, /v_actor IS NULL[\s\S]*?42501/);
  assert.match(migration, /auth\.jwt\(\)\s*->>\s*'aal'[\s\S]*?'aal2'/);
  assert.match(migration, /support_staff_memberships[\s\S]*?is_active\s*=\s*true/);
});

test("contact reveal still requires explicit per-action permission", () => {
  assert.match(migration, /v_permissions\s*->\s*'actions'\s*\?\s*p_action/);
  assert.match(migration, /Your staff permissions do not allow this action/);
});

test("rate limiting and least-privilege helper grants remain enabled", () => {
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /support_access_audit_logs/);
  assert.match(migration, /RATE_LIMITED/);
  assert.match(migration, /REVOKE ALL ON FUNCTION[\s\S]*?FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION[\s\S]*?TO service_role/);
});
