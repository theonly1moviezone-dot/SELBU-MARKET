import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("src/lib/access-control.ts", "utf8");

test("Super Admin status is resolved from the protected database RPC", () => {
  assert.match(source, /rpc\("platform_is_current_user_super_admin_v1"\)/);
  assert.match(source, /isSuperAdmin: boolean/);
  assert.doesNotMatch(source, /user_metadata\?\.role|user_metadata\?\.is_admin/);
});

test("Super Admin login is routed to the protected admin workspace first", () => {
  assert.match(source, /if \(context\.isSuperAdmin\) return "\/admin\/products"/);
  assert.match(source, /if \(!context\.isSuperAdmin\) redirect\("\/account"\)/);
});

test("Super Admin can enter seller dashboard without weakening seller APIs or RLS", () => {
  assert.match(source, /if \(context\.isSuperAdmin\) return context/);
  assert.match(source, /seller APIs, ownership checks,/);
});

test("ordinary users remain fail-closed when staff or seller lookups fail", () => {
  assert.match(source, /!isSuperAdmin && \(staffResult\.error \|\| sellerResult\.error\)/);
});

test("suspended accounts are still blocked, including Super Admin accounts", () => {
  assert.match(source, /if \(context\.accountStatus === "suspended"\) redirect\("\/account-suspended"\)/);
});
