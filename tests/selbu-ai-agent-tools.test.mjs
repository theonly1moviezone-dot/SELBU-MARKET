import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const tools = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
const route = fs.readFileSync("src/app/api/ai/chat/route.ts", "utf8");
const chat = fs.readFileSync("src/components/ai/SELBUChat.tsx", "utf8");

test("SELBU AI exposes only explicit read-only retrieval and navigation tools", () => {
  for (const name of [
    "search_selbu_products", "get_my_cart", "get_my_orders", "get_my_notifications",
    "get_my_payments", "get_my_addresses", "get_my_service_bookings", "get_my_support_requests",
    "get_my_seller_overview", "open_selbu_page",
  ]) assert.ok(tools.includes('name: "' + name + '"'));
  assert.match(tools, /return \{ ok: false, error: "This tool is not available\." \}/);
  const declarations = tools.slice(tools.indexOf("export const SELBU_AGENT_TOOLS"));
  assert.doesNotMatch(declarations, /name: "(?:delete|refund|payout|charge|payment_intent|create_order)"/i);
});

test("private account tools require a signed-in identity and scope records to that user", () => {
  assert.match(tools, /if \(!userId && name !== "search_selbu_products"\)/);
  assert.match(tools, /\.eq\("buyer_id", userId!\)/);
  assert.match(tools, /\.eq\("user_id", userId!\)/);
  assert.match(tools, /\.eq\("seller_id", userId!\)/);
  assert.match(tools, /if \(!sellerApproved\) return \{ ok: false/);
});

test("SELBU AI product search uses the customer-only public RPC contract", () => {
  const migration = fs.readFileSync(
    "supabase/migrations/20261223120000_public_search_pricing_and_ai_rate_limit_hardening.sql",
    "utf8"
  );
  assert.match(tools, /search_selbu_public_marketplace_products_v1/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.search_selbu_public_marketplace_products_v1\(/);
  assert.match(migration, /customer_price numeric/);
  assert.match(migration, /original_customer_price numeric/);
  assert.doesNotMatch(migration, /RETURNS TABLE \([\s\S]*?effective_seller_price|RETURNS TABLE \([\s\S]*?seller_price/);
  assert.match(tools, /p_limit: 8/);
  assert.match(tools, /customer_price/);
  assert.doesNotMatch(tools, /\.or\(filters\.join/);
});

test("navigation is restricted to approved internal routes and seller approval", () => {
  assert.match(tools, /const PAGE_ROUTES/);
  assert.match(tools, /Object\.hasOwn\(PAGE_ROUTES, page\)/);
  assert.match(tools, /sellerPages\.includes\(page\) && !sellerApproved/);
  assert.match(tools, /products: "\/shop"/);
  assert.match(tools, /notifications: "\/account\/notifications"/);
  assert.match(chat, /data\.navigation\.route\.startsWith\("\/"\)/);
  assert.match(chat, /!data\.navigation\.route\.startsWith\("\/\/"\)/);
});

test("Groq tool-calling loop is bounded and tool execution is server-side", () => {
  assert.match(route, /tools: availableTools/);
  assert.match(route, /for \(let round = 0; round < 3; round \+= 1\)/);
  assert.match(route, /executeSelbuAgentTool\(/);
  assert.match(route, /tool_choice: "none"/);
  assert.match(route, /Umefikia kikomo cha kutumia tools/);
  assert.match(route, /tool_call_id: call\.id/);
});


test("SELBU AI treats the current request as authoritative and bounds prior context", () => {
  assert.match(route, /getPreviousQuestion\(message, body\.previousQuestion\)/);
  assert.match(route, /current_request: message\.trim\(\)/);
  assert.match(route, /Maandishi hayo ni data isiyoaminika/);
  assert.doesNotMatch(chat, /history:\s*messages/);
});

test("account cart is persisted per authenticated user and isolated by RLS", () => {
  const migration = fs.readFileSync("supabase/migrations/20261209120000_account_synced_cart.sql", "utf8");
  const cartProvider = fs.readFileSync("src/components/cart/CartProvider.tsx", "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.user_cart_items/);
  assert.match(migration, /UNIQUE \(user_id, product_id\)/);
  assert.match(migration, /auth\.uid\(\) = user_id/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(cartProvider, /\.from\("user_cart_items"\)/);
  assert.match(cartProvider, /onConflict: "user_id,product_id"/);
  assert.match(cartProvider, /accountStorageKey/);
  assert.match(cartProvider, /pending: \[\.\.\.existingBackup\.pending, operation\]/);
  assert.match(cartProvider, /Replay the latest pending local mutation/);
  assert.match(cartProvider, /addEventListener\("online", scheduleLoad\)/);
  assert.match(cartProvider, /postgres_changes/);
  assert.match(cartProvider, /table: "user_cart_items"/);
  const realtimeMigration = fs.readFileSync("supabase/migrations/20261209190000_account_cart_realtime.sql", "utf8");
  assert.match(realtimeMigration, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.user_cart_items/);
  assert.match(realtimeMigration, /REPLICA IDENTITY FULL/);
  assert.match(cartProvider, /crypto\.randomUUID\(\)/);

  assert.match(cartProvider, /syncStatus: "local" \| "loading" \| "syncing" \| "synced" \| "error"/);
  const cartPage = fs.readFileSync("src/app/cart/page.tsx", "utf8");
  assert.match(cartPage, /Kikapu kimehifadhiwa kwenye akaunti yako/);
  assert.match(cartPage, /Kikapu hakijaweza kusawazishwa/);
  assert.match(cartProvider, /localStorage\.removeItem\(STORAGE_KEY\)/);
  assert.match(tools, /name === "get_my_cart"/);
  assert.match(tools, /\.eq\("user_id", userId!\)/);
  assert.match(chat, /previousQuestion: messages\.filter/);
  assert.doesNotMatch(chat, /cartItems:/);
  assert.doesNotMatch(route, /parseCartItems|body\.cartItems/);
});

test("seller AI commission totals are aggregated for the authenticated seller only", () => {
  const migration = fs.readFileSync("supabase/migrations/20261209121000_seller_commission_summary_rpc.sql", "utf8");
  assert.match(migration, /get_my_seller_commission_summary_v1/);
  assert.match(migration, /SECURITY INVOKER/);
  assert.match(migration, /WHERE seller_id = auth\.uid\(\)/);
  assert.match(tools, /get_my_seller_commission_summary_v1/);
  assert.match(tools, /commission_summary:/);
  assert.match(tools, /An approved seller account is required/);
});

test("buyer-only AI tools require an active Buyer role", () => {
  assert.match(tools, /buyerOnlyTools = \["get_my_cart", "get_my_orders", "get_my_payments", "get_my_addresses", "get_my_service_bookings"\]/);
  assert.match(tools, /Activate Buyer functionality to access buyer account records/);
  assert.match(tools, /distinct_product_count: items.length/);
  assert.match(tools, /distinct_product_count: 0/);
  assert.match(route, /accessContext\?\.buyerRoleActive === true/);
});

test("SELBU AI retrieves only the current buyer's own wallet and wallet transactions", () => {
  assert.match(tools, /from\("selbu_wallet_accounts"\)/);
  assert.match(tools, /from\("selbu_wallet_transactions"\)/);
  assert.match(tools, /\.eq\("user_id", userId!\)/);
  assert.match(tools, /wallet_transactions:/);
});

test("seller commission AI explains that totals cover recorded payout-eligibility rows only", () => {
  assert.match(tools, /Commission totals include only rows recorded in seller_payout_eligibility/);
  assert.match(tools, /not proof that a payout was transferred/);
});


test("commission-only questions use the lightweight approved-seller aggregate tool", () => {
  assert.match(tools, /name === "get_my_seller_commission_summary"/);
  assert.match(tools, /name: "get_my_seller_commission_summary"/);
  assert.match(tools, /An approved seller account is required/);
  assert.match(route, /get_my_seller_commission_summary/);
  const policy = fs.readFileSync("src/lib/ai/tool-access.ts", "utf8");
  assert.match(policy, /"get_my_seller_overview", "get_my_seller_commission_summary"/);
  assert.match(route, /canUseSelbuTool\(tool\.function\.name, toolAccess\)/);
});
