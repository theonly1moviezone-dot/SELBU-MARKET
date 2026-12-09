import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("src/app/api/ai/chat/route.ts", "utf8");
const chat = fs.readFileSync("src/components/ai/SELBUChat.tsx", "utf8");
const knowledgeBuilder = fs.readFileSync("scripts/build-ai-knowledge.mjs", "utf8");

test("SELBU AI sends only the current question and isolates each request", () => {
  assert.match(chat, /JSON\.stringify\(\{ message \}\)/);
  assert.doesNotMatch(chat, /history:\s*messages/);
  assert.match(route, /Each request is an independent turn/);
  assert.match(route, /\{ role: "user" as const, content: message\.trim\(\) \}/);
  assert.doesNotMatch(route, /safeHistory|conversationHistory/);
});

test("buyer private account queries are scoped to the authenticated user", () => {
  assert.match(route, /\.from\("customer_addresses"\)[\s\S]*?\.eq\("user_id", userId\)/);
  assert.match(route, /\.from\("marketplace_payment_receipts"\)[\s\S]*?\.eq\("buyer_id", userId\)/);
  assert.match(route, /\.from\("marketplace_refund_transactions"\)[\s\S]*?\.eq\("buyer_id", userId\)/);
  assert.match(route, /\.from\("customer_support_requests"\)[\s\S]*?\.eq\("user_id", userId\)/);
});

test("seller private context requires approved seller status and is user-scoped", () => {
  assert.match(route, /accessContext\?\.sellerStatus === "approved" && isSellerBusinessQuestion\(message\)/);
  assert.match(route, /\.from\("products"\)[\s\S]*?\.eq\("seller_id", userId\)/);
  assert.match(route, /\.from\("seller_payout_eligibility"\)[\s\S]*?\.eq\("seller_id", userId\)/);
  assert.match(route, /\.from\("order_items"\)[\s\S]*?\.eq\("seller_id", userId\)/);
});

test("staff sessions do not receive customer or internal staff records through this assistant", () => {
  assert.match(route, /authenticatedUser && !accessContext\?\.staffRole/);
  assert.match(route, /STAFF PRIVACY BOUNDARY/);
  assert.match(route, /accessContext\?\.staffRole \? null : authenticatedUser\?\.id/);
  assert.match(route, /!accessContext\?\.staffRole && accessContext\?\.sellerStatus === "approved"/);
  assert.match(knowledgeBuilder, /customer-care/);
  assert.match(knowledgeBuilder, /backoffice/);
  assert.ok(knowledgeBuilder.includes('"(admin)"'));
});

test("public services and each user's own service bookings are scoped correctly", () => {
  assert.match(route, /\.from\("marketplace_services"\)[\s\S]*?\.eq\("status", "approved"\)[\s\S]*?\.eq\("is_active", true\)/);
  assert.match(route, /\.from\("service_bookings"\)[\s\S]*?\.eq\("buyer_id", userId\)/);
  assert.match(route, /\.from\("service_bookings"\)[\s\S]*?\.eq\("provider_id", userId\)/);
  assert.doesNotMatch(route, /service_booking_private/);
});

test("database failures are not represented as empty account histories", () => {
  assert.match(route, /DATABASE_QUERY_FAILED/);
  assert.match(route, /do not claim there are no receipts/);
  assert.match(route, /do not claim there are no sales/);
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
  assert.match(route, /Each request is an independent turn/);
});
test("category questions are answered deterministically from canonical configuration", () => {
  assert.ok(route.includes("isProductCategoryQuestion(message)"));
  assert.ok(route.includes('getVerifiedCategoryAnswer(english ? "en" : "sw")'));
  assert.ok(route.includes("max_completion_tokens: 1400"));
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
  assert.ok(route.includes('getSelbuKnowledge(!authenticatedUser ? "public"') && route.includes(", message)}"));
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
  assert.match(route, /canReadPrivateAccountData && !isPrivilegedStaffSession/);
});

test("SELBU AI only exposes private tools permitted by the verified account roles", () => {
  assert.match(route, /const availableTools = SELBU_AGENT_TOOLS\.filter/);
  assert.match(route, /if \(!canReadPrivateAccountData \|\| !accessContext\) return false/);
  assert.match(route, /buyerToolNames\.has\(name\) return accessContext\.buyerRoleActive/);
  assert.match(route, /accessContext\.sellerRoleActive && accessContext\.sellerStatus === "approved"/);
  assert.match(route, /tools: availableTools/);
});
