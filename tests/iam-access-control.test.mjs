import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("OAuth callback uses registration intent only for self-service Buyer activation", async () => {
  const source = await read("../src/app/auth/callback/route.ts");
  assert.match(source, /exchangeCodeForSession/);
  assert.match(source, /searchParams\.get\(["']account_type["']\)/);
  assert.match(source, /account_enable_buyer_v1/);
  assert.match(source, /account_type: "seller"/);
  assert.doesNotMatch(source, /account_set_active_mode_v1/);
  assert.doesNotMatch(source, /user_account_roles/);
});

test("seller layout permits a Super Admin read-only preview without granting Seller permissions", async () => {
  const source = await read("../src/app/seller/layout.tsx");
  const access = await read("../src/lib/access-control.ts");
  assert.match(source, /requireApprovedSeller/);
  assert.match(source, /isPlatformSuperAdmin/);
  assert.match(source, /read-only/i);
  assert.match(access, /if \(context\.isPlatformSuperAdmin\) return context/);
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
  const sql = await read("../supabase/legacy-migrations/20261205190000_identity_access_and_staff_permissions.sql");
  assert.match(sql, /platform_super_admins/);
  assert.match(sql, /not coalesce\(v_permissions->'actions' \? p_action,false\)/);
  assert.match(sql, /revoke all on public\.platform_super_admins from public, anon, authenticated/i);
  assert.doesNotMatch(sql, /insert into public\.platform_super_admins\s*\(/i);
});

test("staff invitations require verified matching email and are one-time", async () => {
  const sql = await read("../supabase/legacy-migrations/20261205190000_identity_access_and_staff_permissions.sql");
  assert.match(sql, /platform_accept_staff_invite_v1/);
  assert.match(sql, /email_verified/);
  assert.match(sql, /v_invite\.email <> v_email/);
  assert.match(sql, /accepted_at is null/);
});

test("buyer GPS capture is explicit, one-time, and keeps manual address flow", async () => {
  const page = await read("../src/app/account/addresses/page.tsx");
  const sql = await read("../supabase/legacy-migrations/20261205190000_identity_access_and_staff_permissions.sql");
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
  const sql = await read("../supabase/legacy-migrations/20261205200000_iam_api_security_followup.sql");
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
  assert.equal((source.match(/!accessContext\.sellerRoleActive/g) ?? []).length, 2);
});


test("buyer and seller permissions are authoritative database roles, separate from staff/admin", async () => {
  const sql = await read("../supabase/migrations/20261209130000_multi_role_account_architecture.sql");
  const access = await read("../src/lib/access-control.ts");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_account_roles/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON public\.user_account_roles FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /account_enable_buyer_v1/);
  assert.match(sql, /account_set_active_mode_v1/);
  assert.match(sql, /NEW\.raw_user_meta_data->>'account_type' IN \('buyer','both'\)/);
  assert.match(sql, /NEW\.status = 'approved'/);
  assert.match(sql, /platform_super_admins/);
  assert.match(access, /platform_my_access_context_v1/);
  assert.doesNotMatch(access, /user_metadata\?\.account_type/);
});

test("seller-only checkout and service booking are blocked at the database boundary", async () => {
  const sql = await read("../supabase/migrations/20261209130000_multi_role_account_architecture.sql");
  const checkoutLayout = await read("../src/app/checkout/layout.tsx");
  const ordersLayout = await read("../src/app/orders/layout.tsx");
  assert.match(sql, /selbu_require_buyer_role_for_order_v1/);
  assert.match(sql, /selbu_require_buyer_role_for_service_booking_v1/);
  assert.match(sql, /r\.role = 'buyer' AND r\.is_active = true/);
  assert.match(checkoutLayout, /requireBuyerRole/);
  assert.match(ordersLayout, /requireBuyerRole/);
});

test("seller deactivation preserves records, checks outstanding obligations, and supports reapplication", async () => {
  const sql = await read("../supabase/migrations/20261209130000_multi_role_account_architecture.sql");
  const reapply = await read("../supabase/migrations/20261209140000_seller_reactivation_workflow.sql");
  const settings = await read("../src/app/seller/settings/page.tsx");
  const sellPage = await read("../src/app/sell/page.tsx");
  assert.match(sql, /account_deactivate_seller_v1/);
  assert.match(sql, /seller_payout_eligibility/);
  assert.match(sql, /eligibility_status <> 'paid'/);
  assert.match(sql, /oi\.status = 'delivered'[\s\S]*?pe\.order_item_id = oi\.id/);
  assert.match(sql, /order_cancellation_requests/);
  assert.match(sql, /cr\.order_item_id IS NULL OR cr\.order_item_id = oi\.id/);
  assert.match(sql, /order_item_refund_requests/);
  assert.match(sql, /rr\.recovery_required = true/);
  assert.match(sql, /service_bookings/);
  assert.match(sql, /premium_subscriptions/);
  assert.match(sql, /archived_at = COALESCE/);
  assert.doesNotMatch(sql, /DELETE FROM public\.products/i);
  assert.match(reapply, /account_request_seller_reactivation_v1/);
  assert.match(settings, /account_deactivate_seller_v1/);
  assert.match(settings, /role="dialog"/);
  assert.match(sellPage, /account_request_seller_reactivation_v1/);
});

test("authenticated Seller-only accounts can activate Buyer without another identity", async () => {
  const page = await read("../src/app/become-buyer/page.tsx");
  const client = await read("../src/app/become-buyer/BecomeBuyerClient.tsx");
  const sellerDashboard = await read("../src/app/seller/page.tsx");
  assert.match(page, /requireSignedInUser/);
  assert.match(client, /account_enable_buyer_v1/);
  assert.match(sellerDashboard, /Go to Marketplace/);
  assert.match(sellerDashboard, /Become a Buyer/);
  assert.match(sellerDashboard, /href="\/account"/);
});

test("new Google Seller-only registration does not receive Buyer role through login callback", async () => {
  const callback = await read("../src/app/auth/callback/route.ts");
  assert.match(callback, /requestedMode === "seller"/);
  assert.match(callback, /account_type: "seller"/);
  assert.match(callback, /!requestedMode && data\.user\.user_metadata\?\.account_type !== "seller"/);
  assert.match(callback, /account_my_access_v1/);
  assert.match(callback, /account_enable_buyer_v1/);
});

test("seller application approval cannot be self-granted", async () => {
  const sql = await read("../supabase/migrations/20261209130000_multi_role_account_architecture.sql");
  assert.match(sql, /Only an authorized platform administrator can approve a seller/);
  assert.match(sql, /Only an authorized platform administrator can change seller application status/);
  assert.match(sql, /platform_super_admins a WHERE a.user_id = auth.uid\(\)/);
});

test("dashboard switching persists the selected active mode without changing roles", async () => {
  const switcher = await read("../src/components/account/AccountModeButton.tsx");
  const account = await read("../src/app/account/AccountClient.tsx");
  const seller = await read("../src/app/seller/page.tsx");
  const buyerLayout = await read("../src/app/account/payments/layout.tsx");
  assert.match(switcher, /account_set_active_mode_v1/);
  assert.match(switcher, /p_mode: mode/);
  assert.match(account, /mode="seller"/);
  assert.match(seller, /mode="buyer"/);
  assert.match(buyerLayout, /requireBuyerRole/);
});

test("Seller-only accounts retain shared account settings but cannot open buyer-only records", async () => {
  const accountLayout = await read("../src/app/account/layout.tsx");
  const account = await read("../src/app/account/AccountClient.tsx");
  const buyerLayouts = [
    "../src/app/account/addresses/layout.tsx",
    "../src/app/account/payments/layout.tsx",
    "../src/app/account/service-bookings/layout.tsx",
    "../src/app/account/wishlist/layout.tsx",
    "../src/app/account/overview/layout.tsx",
  ];
  assert.match(accountLayout, /requireSignedInUser/);
  assert.match(account, /buyerRoleActive \|\| !\[/);
  for (const path of buyerLayouts) assert.match(await read(path), /requireBuyerRole/);
});

test("deactivated sellers cannot mutate product media, discounts or Premium membership", async () => {
  const sql = await read("../supabase/migrations/20261209160000_seller_role_write_guards.sql");
  const roleSql = await read("../supabase/migrations/20261209130000_multi_role_account_architecture.sql");
  assert.match(sql, /AS RESTRICTIVE/);
  assert.match(sql, /product_media/);
  assert.match(sql, /product_price_offers/);
  assert.match(sql, /selbu_require_active_seller_for_offer_write_v1/);
  assert.match(sql, /selbu_require_active_seller_for_premium_v1/);
  assert.match(roleSql, /UPDATE public\.product_price_offers/);
  assert.match(roleSql, /UPDATE public\.marketplace_services/);
});

test("seller archive operation cannot bypass product moderation or edit product content", async () => {
  const sql = await read("../supabase/migrations/20261209170000_safe_product_archive_trigger_compatibility.sql");
  assert.match(sql, /current_setting\('selbu\.seller_archive',true\) = 'true'/);
  assert.match(sql, /NEW\.is_active IS DISTINCT FROM false/);
  assert.match(sql, /NEW\.archived_by IS DISTINCT FROM v_actor/);
  assert.match(sql, /NEW\.name IS DISTINCT FROM OLD\.name/);
  assert.match(sql, /NEW\.quantity_unit IS DISTINCT FROM OLD\.quantity_unit/);
  assert.match(sql, /set_config\('selbu\.seller_archive','true',true\)/);
});

test("inactive sellers cannot expose products, services, search results or premium showcase", async () => {
  const sql = await read("../supabase/migrations/20261209180000_active_seller_public_visibility.sql");
  assert.match(sql, /selbu_is_active_seller/);
  assert.match(sql, /public\.products AS RESTRICTIVE/);
  assert.match(sql, /public\.marketplace_services AS RESTRICTIVE/);
  assert.match(sql, /public\.product_price_offers AS RESTRICTIVE/);
  assert.match(sql, /search_selbu_marketplace_products\(/);
  assert.match(sql, /search_selbu_marketplace_products_v2\(/);
  assert.match(sql, /get_premium_showcase_products\(/);
  assert.match(sql, /AND public\.selbu_is_active_seller\(p\.seller_id\)/);
});


test("temporary role lookup failure preserves the authenticated session instead of sending the user back to login", async () => {
  const access = await read("../src/lib/access-control.ts");
  const continuation = await read("../src/app/auth/continue/route.ts");
  const fallback = await read("../src/app/auth/access-unavailable/page.tsx");
  assert.match(access, /redirect\("\/auth\/access-unavailable"\)/);
  assert.match(continuation, /auth\/access-unavailable/);
  assert.doesNotMatch(continuation, /login\?error=access_control_unavailable/);
  assert.match(fallback, /Session yako inaweza kuwa bado halali/);
  assert.match(fallback, /sehemu binafsi za akaunti zimefungwa kwa muda/);
  assert.match(fallback, /href="\/auth\/continue"/);
});


test("platform super-admin post-login destination resolves to an existing protected dashboard", async () => {
  const access = await read("../src/lib/access-control.ts");
  const adminPage = await read("../src/app/admin/page.tsx");
  assert.match(access, /if \(context\.isPlatformSuperAdmin \|\| context\.isMarketplaceAdmin\) return "\/admin"/);
  assert.match(adminPage, /requireMarketplaceAdmin/);
  for (const route of ["/admin/products", "/admin/services", "/admin/cancellations", "/admin/staff"]) {
    assert.ok(adminPage.includes(route));
  }
});


test("legacy Seller-only accounts do not silently receive Buyer permissions during role backfill", async () => {
  const initialMigration = await read("../supabase/migrations/20261209130000_multi_role_account_architecture.sql");
  const migration = await read("../supabase/migrations/20261209200000_preserve_seller_only_role_intent.sql");
  assert.match(initialMigration, /FROM auth\.users u\s+WHERE lower\(coalesce\(u\.raw_user_meta_data->>'account_type',''\)\) <> 'seller'/);
  assert.match(initialMigration, /WHEN lower\(coalesce\(u\.raw_user_meta_data->>'account_type',''\)\) = 'seller'[\s\S]*?THEN 'seller' ELSE NULL END/);
  assert.match(migration, /raw_user_meta_data->>'account_type'\s*,\s*''\)\) = 'seller'/);
  assert.match(migration, /r\.grant_source = 'migration'/);
  assert.match(migration, /r\.role = 'buyer'/);
  assert.match(migration, /is_active = false/);
  assert.match(migration, /seller_only_legacy_backfill/);
  assert.match(migration, /WHEN EXISTS \([\s\S]*?r\.role = 'seller'[\s\S]*?THEN 'seller'/);
  assert.match(migration, /ELSE NULL/);
});


test("marketplace admin routes have server-side authorization and staff tools remain super-admin-only", async () => {
  const access = await read("../src/lib/access-control.ts");
  const layout = await read("../src/app/admin/layout.tsx");
  const adminPage = await read("../src/app/admin/page.tsx");
  const staffPage = await read("../src/app/admin/staff/page.tsx");
  assert.match(access, /export async function requireMarketplaceAdmin\(\)/);
  assert.match(access, /if \(!context\.isMarketplaceAdmin && !context\.isPlatformSuperAdmin\) redirect\("\/account"\)/);
  assert.match(access, /if \(context\.isPlatformSuperAdmin \|\| context\.isMarketplaceAdmin\) return "\/admin"/);
  assert.match(layout, /requireMarketplaceAdmin/);
  assert.doesNotMatch(layout, /requirePlatformSuperAdmin/);
  assert.match(adminPage, /access\.isPlatformSuperAdmin \? \[\{ href: "\/admin\/staff"/);
  assert.match(staffPage, /requirePlatformSuperAdmin/);
});

test("public approved product media reads remain available while only seller media writes require an active role", async () => {
  const sql = await read("../supabase/migrations/20261209160000_seller_role_write_guards.sql");
  assert.match(sql, /CREATE POLICY "SELBU active seller role required for product media inserts"[\s\S]*?ON public\.product_media AS RESTRICTIVE[\s\S]*?FOR INSERT TO authenticated/);
  assert.match(sql, /CREATE POLICY "SELBU active seller role required for product media deletes"[\s\S]*?ON public\.product_media AS RESTRICTIVE[\s\S]*?FOR DELETE TO authenticated/);
  assert.doesNotMatch(sql, /FOR ALL TO anon, authenticated|FOR ALL TO authenticated/);
  assert.doesNotMatch(sql, /CREATE POLICY[^;]+ON public\.product_media[^;]*FOR SELECT TO anon/is);
});
