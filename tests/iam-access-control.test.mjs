import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("OAuth callback never trusts account_type query parameters", async () => {
  const source = await read("../src/app/auth/callback/route.ts");
  assert.match(source, /exchangeCodeForSession/);
  assert.match(source, /\/auth\/continue/);
  assert.doesNotMatch(source, /searchParams\.get\(["']account_type["']\)/);
  assert.doesNotMatch(source, /updateUser\(/);
});

test("seller layout uses server-side approved application guard without development bypass", async () => {
  const source = await read("../src/app/seller/layout.tsx");
  assert.match(source, /requireApprovedSeller/);
  assert.doesNotMatch(source, /NODE_ENV/);
  assert.doesNotMatch(source, /useEffect/);
});

test("staff and account routes have server-side authorization layouts", async () => {
  const account = await read("../src/app/account/layout.tsx");
  const staff = await read("../src/app/customer-care/dashboard/layout.tsx");
  assert.match(account, /requireSignedInUser/);
  assert.match(staff, /requireCustomerCareStaff/);
});

test("permission migration provisions no super-admin and enforces explicit action permissions", async () => {
  const sql = await read("../supabase/migrations/20261205190000_identity_access_and_staff_permissions.sql");
  assert.match(sql, /platform_super_admins/);
  assert.match(sql, /not coalesce\(v_permissions->'actions' \? p_action,false\)/);
  assert.match(sql, /revoke all on public\.platform_super_admins from public, anon, authenticated/i);
  assert.doesNotMatch(sql, /insert into public\.platform_super_admins\s*\(/i);
});

test("staff invitations require verified matching email and are one-time", async () => {
  const sql = await read("../supabase/migrations/20261205190000_identity_access_and_staff_permissions.sql");
  assert.match(sql, /platform_accept_staff_invite_v1/);
  assert.match(sql, /email_verified/);
  assert.match(sql, /v_invite\.email <> v_email/);
  assert.match(sql, /accepted_at is null/);
});

test("buyer GPS capture is explicit, one-time, and keeps manual address flow", async () => {
  const page = await read("../src/app/account/addresses/page.tsx");
  const sql = await read("../supabase/migrations/20261205190000_identity_access_and_staff_permissions.sql");
  assert.match(page, /getCurrentPosition/);
  assert.doesNotMatch(page, /watchPosition/);
  assert.match(page, /Tumia GPS mara moja/);
  assert.match(page, /Angalia ramani/);
  assert.match(sql, /customer_addresses_gps_consent_check/);
});

test("dual-role accounts are offered a separate buyer or approved-seller mode choice", async () => {
  const resolver = await read("../src/lib/access-control.ts");
  const page = await read("../src/app/auth/choose-mode/page.tsx");
  assert.match(resolver, /preferredMode === "both"\) return "\/auth\/choose-mode"/);
  assert.match(page, /sellerStatus === "approved"/);
});

test("follow-up migration blocks legacy Customer Care RPC bypasses and suspended staff", async () => {
  const sql = await read("../supabase/migrations/20261205200000_iam_api_security_followup.sql");
  assert.match(sql, /v_account_status = 'suspended'/);
  assert.match(sql, /not coalesce\(v_permissions->'actions' \? p_action,false\)/);
  assert.match(sql, /customer_care_staff_list_requests_v2\(\).*from public, anon, authenticated/s);
  assert.match(sql, /customer_care_staff_get_request_detail_v2\(uuid\).*from public, anon, authenticated/s);
  assert.match(sql, /customer_care_staff_update_request_status_v2\(uuid, text\).*from public, anon, authenticated/s);
});

test("SELBU AI authorization uses server-resolved seller approval and blocks suspended accounts", async () => {
  const source = await read("../src/app/api/ai/chat/route.ts");
  assert.match(source, /getAccessContext/);
  assert.match(source, /accessContext\?\.accountStatus === "suspended"/);
  assert.match(source, /accessContext\?\.sellerStatus === "approved"/);
  assert.doesNotMatch(source, /authenticatedUser\.user_metadata\?\.account_type/);
});

test("seller video API requires active account and approved seller for upload and delete", async () => {
  const source = await read("../src/app/api/seller/product-video/route.ts");
  assert.equal((source.match(/getAccessContext\(\)/g) ?? []).length, 2);
  assert.equal((source.match(/accessContext\.accountStatus === "suspended"/g) ?? []).length, 2);
  assert.equal((source.match(/accessContext\.sellerStatus !== "approved"/g) ?? []).length, 2);
});
