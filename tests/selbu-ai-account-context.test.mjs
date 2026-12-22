import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("src/app/api/ai/chat/route.ts", "utf8");
const chat = fs.readFileSync("src/components/ai/SELBUChat.tsx", "utf8");
const knowledgeBuilder = fs.readFileSync("scripts/build-ai-knowledge.mjs", "utf8");

test("SELBU AI sends only the last user question for follow-ups", () => {
  assert.match(chat, /previousQuestion: messages\.filter/);
  assert.doesNotMatch(chat, /history:\s*messages/);
  assert.match(route, /getPreviousQuestion\(message, body\.previousQuestion\)/);
  assert.match(route, /current_request: message\.trim\(\)/);
  assert.doesNotMatch(route, /safeHistory|conversationHistory/);
});

test("buyer private account queries are scoped to the authenticated user", () => {
  const tools = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
  assert.match(tools, /\.from\("customer_addresses"\)[\s\S]*?\.eq\("user_id", userId!\)/);
  assert.match(tools, /\.from\("marketplace_payment_receipts"\)[\s\S]*?\.eq\("buyer_id", userId!\)/);
  assert.match(tools, /\.from\("marketplace_refund_transactions"\)[\s\S]*?\.eq\("buyer_id", userId!\)/);
  assert.match(tools, /\.from\("customer_support_requests"\)[\s\S]*?\.eq\("user_id", userId!\)/);
  assert.match(tools, /\.from\("selbu_wallet_accounts"\)[\s\S]*?\.eq\("user_id", userId!\)/);
});

test("seller private context requires an active approved Seller role and is user-scoped", () => {
  const tools = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
  assert.match(route, /accessContext\?\.sellerRoleActive === true &&\s*accessContext\.sellerStatus === "approved"/);
  assert.match(tools, /\.from\("products"\)[\s\S]*?\.eq\("seller_id", userId!/);
  assert.match(tools, /\.from\("seller_payout_eligibility"\)[\s\S]*?\.eq\("seller_id", userId!/);
  assert.match(tools, /\.from\("order_items"\)[\s\S]*?\.eq\("seller_id", userId!/);
});

test("staff and platform administrators receive public-only SELBU AI tools", () => {
  assert.match(route, /isPrivilegedStaffSession/);
  assert.match(route, /STAFF\/ADMIN PRIVACY BOUNDARY/);
  assert.match(route, /!canReadPrivateAccountData/);
  assert.match(route, /availableTools = SELBU_AGENT_TOOLS\.filter/);
  assert.match(route, /tools: availableTools/);
  assert.doesNotMatch(route, /tools: SELBU_AGENT_TOOLS,/);
  assert.match(knowledgeBuilder, /customer-care/);
  assert.match(knowledgeBuilder, /backoffice/);
  assert.ok(knowledgeBuilder.includes('"(admin)"'));
});

test("public services and each user's own service bookings are scoped correctly", () => {
  const tools = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
  assert.match(route, /\.from\("marketplace_services"\)[\s\S]*?\.eq\("status", "approved"\)[\s\S]*?\.eq\("is_active", true\)/);
  assert.match(tools, /\.from\("service_bookings"\)[\s\S]*?\.eq\("buyer_id", userId!/);
  assert.match(tools, /\.from\("service_bookings"\)[\s\S]*?\.eq\("provider_id", userId!/);
  assert.match(tools, /name: "get_my_service_bookings"/);
});

test("database failures are returned as explicit retrieval errors, not empty account histories", () => {
  const tools = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
  assert.match(tools, /if \(error\) return \{ ok: false, error:/);
  assert.match(tools, /Payment receipts unavailable/);
  assert.match(route, /Ikiwa tool imerudisha error, sema wazi kuwa taarifa haikupatikana/);
});

test("SELBU AI prompt restricts responses to SELBU MARKET", () => {
  assert.match(route, /Wewe ni msaidizi wa SELBU MARKET pekee/);
  assert.match(route, /Ikiwa swali halihusu SELBU MARKET/);
});


test("canonical product categories are directly available to SELBU AI", () => {
  const categories = fs.readFileSync("src/lib/product-categories.ts", "utf8");
  assert.ok(route.includes("PRODUCT_CATEGORIES"));
  assert.ok(route.includes("function getVerifiedCategoryAnswer"));
  assert.ok(route.includes("src/lib/product-categories.ts"));
  assert.equal((categories.match(/\{ value:/g) ?? []).length, 11);
});
test("prior visible chat messages are not submitted as trusted model context", () => {
  assert.doesNotMatch(chat, /history:\s*messages/);
  assert.doesNotMatch(route, /Client-provided assistant turns can be forged/);
  assert.match(route, /current_request: message\.trim\(\)/);
});
test("category questions are answered deterministically from canonical configuration", () => {
  assert.ok(route.includes("isProductCategoryQuestion(message)"));
  assert.ok(route.includes('getVerifiedCategoryAnswer(english ? "en" : "sw")'));
  assert.match(route, /max_completion_tokens: toolChoice === "auto" \? 1400 : 900/);
});


test("account mode answers distinguish buyer, seller and dual-role preferences", () => {
  assert.ok(route.includes("function isAccountModesQuestion"));
  assert.ok(route.includes("Buyer & Seller"));
  assert.ok(route.includes("seller application to be approved"));
  assert.ok(route.includes("Vipengele vya biashara ya muuzaji vinahitaji ombi la seller kuidhinishwa"));
});


test("public deterministic facts do not depend on Supabase or the Groq provider being configured", () => {
  const categoryHandler = route.indexOf("if (isAccountModesQuestion(message) || isProductCategoryQuestion(message) || isSubcategoryQuestion(message))");
  assert.ok(categoryHandler >= 0);
  assert.ok(categoryHandler < route.indexOf("const apiKey = process.env.GROQ_API_KEY"));
  assert.ok(categoryHandler < route.indexOf("createSupabaseServerClient()"));
  assert.ok(route.includes("checkLocalAiRateLimit(request, null, 30, 60)"));
});

test("product-category intent does not misclassify service-category questions", () => {
  assert.ok(route.includes("const serviceContext ="));
  assert.ok(route.includes("if (serviceContext || isSubcategoryQuestion(normalized)) return false;"));
});


test("generated website knowledge is query-ranked and includes page headings without exposing admin knowledge", () => {
  assert.match(knowledgeBuilder, /headings/);
  assert.match(knowledgeBuilder, /scoreEntry/);
  assert.ok(knowledgeBuilder.includes('getSelbuKnowledge(accountType?: string, question = "")'));
  assert.ok(knowledgeBuilder.includes("admin/staff knowledge is excluded"));
  assert.ok(route.includes("getSelbuKnowledge(knowledgeMode, message)"));
});


test("SELBU AI preserves a valid session when role lookup is temporarily unavailable", () => {
  assert.match(route, /const \{ data: sessionData, error: sessionError \} = accessContext/);
  assert.match(route, /await supabase\.auth\.getUser\(\)/);
  assert.match(route, /The user is authenticated, but account-role verification is temporarily unavailable/);
  assert.match(route, /Do not claim they are logged out/);
  assert.match(route, /canReadPrivateAccountData/);
});

test("SELBU AI resolves account identity with one reusable Supabase server client", async () => {
  const access = fs.readFileSync("src/lib/access-control.ts", "utf8");
  assert.match(route, /getAccessContext\(supabase\)/);
  assert.match(access, /getAccessContext\(client\?: SupabaseClient\)/);
  assert.match(access, /platform_my_access_context_v1/);
  assert.doesNotMatch(route, /from\("products"\)/);
  assert.match(route, /search_selbu_products/);
});

test("platform administrators and Customer Care staff receive no private SELBU AI account retrieval", () => {
  assert.match(route, /accessContext\?\.staffRole \|\| accessContext\?\.isPlatformSuperAdmin/);
  assert.match(route, /isPrivilegedStaffSession/);
  assert.match(route, /canReadPrivateAccountData = Boolean\(accessContext && authenticatedUser && !isPrivilegedStaffSession\)/);
});

test("SELBU AI only exposes private tools permitted by the verified account roles", () => {
  assert.match(route, /const availableTools = SELBU_AGENT_TOOLS\.filter/);
  const policy = fs.readFileSync("src/lib/ai/tool-access.ts", "utf8");
  assert.match(route, /canUseSelbuTool\(tool\.function\.name, toolAccess\)/);
  assert.match(policy, /if \(!access\.privateAccess\) return false/);
  assert.match(policy, /BUYER_TOOLS\.has\(name\)\) return access\.buyerEnabled/);
  assert.match(route, /accessContext\.sellerStatus === "approved"/);
  assert.match(route, /tools: availableTools/);
});


test("marketplace administrators are treated as privileged public-only AI sessions", () => {
  const access = fs.readFileSync("src/lib/access-control.ts", "utf8");
  const migration = fs.readFileSync("supabase/migrations/20261209150000_unified_account_access_context.sql", "utf8");
  assert.match(migration, /'is_marketplace_admin', EXISTS/);
  assert.match(migration, /FROM public\.marketplace_admins ma[\s\S]*?ma\.user_id = auth\.uid\(\)/);
  assert.match(access, /isMarketplaceAdmin: accountData\.is_marketplace_admin === true/);
  assert.match(route, /accessContext\?\.isMarketplaceAdmin/);
});


test("account cart online writes and offline replay share a per-product queue and preserve newly queued work", () => {
  const cartProvider = fs.readFileSync("src/components/cart/CartProvider.tsx", "utf8");
  assert.match(cartProvider, /async function writeAccountCartOperation/);
  assert.match(cartProvider, /accountCartWriteQueues\.get\(queueKey\)/);
  assert.match(cartProvider, /const pendingBackup = readAccountCartBackup\(user\.id\)/);
  assert.match(cartProvider, /const latestBackup = readAccountCartBackup\(user\.id\)/);
  assert.match(cartProvider, /items: latestBackup\.items,[\s\S]*?pending: latestBackup\.pending\.filter/);
  assert.match(cartProvider, /await writeAccountCartOperation\(user\.id, operation\)/);
});


test("account cart retrieval requires an active Buyer role at both AI boundaries", () => {
  const tools = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
  assert.match(route, /buyerEnabled: canReadPrivateAccountData && accessContext\?\.buyerRoleActive === true/);
  assert.match(tools, /buyerOnlyTools = \["get_my_cart", "get_my_orders"/);
  assert.match(tools, /buyerOnlyTools\.includes\(name\) && !buyerEnabled/);
});

test("Platform Super Admin receives Seller Dashboard UI knowledge without private seller tools", () => {
  assert.match(route, /isPlatformSuperAdmin\s*\?\s*"seller"/);
  assert.match(route, /STAFF\/ADMIN PRIVACY BOUNDARY/);
  assert.match(route, /privateAccess: canReadPrivateAccountData/);
  assert.match(route, /availableTools = SELBU_AGENT_TOOLS\.filter/);
});

test("seller application route is included in public onboarding knowledge, not private seller dashboard knowledge", () => {
  assert.match(knowledgeBuilder, /if \(segments\.includes\("seller"\)\) return "seller";/);
  assert.match(knowledgeBuilder, /if \(segments\.includes\("sell"\)\) return "public";/);
});

test("Swahili and English marketplace terms expand into matching knowledge retrieval terms", () => {
  assert.match(knowledgeBuilder, /QUERY_ALIASES/);
  assert.match(knowledgeBuilder, /"kikapu": \["cart", "basket"\]/);
  assert.match(knowledgeBuilder, /"marejesho": \["refund", "refunds"\]/);
  assert.match(knowledgeBuilder, /"anwani": \["address", "addresses", "delivery"\]/);
});
