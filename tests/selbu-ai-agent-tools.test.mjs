import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const tools = fs.readFileSync("src/lib/ai/agent-tools.ts", "utf8");
const route = fs.readFileSync("src/app/api/ai/chat/route.ts", "utf8");
const chat = fs.readFileSync("src/components/ai/SELBUChat.tsx", "utf8");

test("SELBU AI exposes only explicit read-only product, order and navigation tools", () => {
  assert.match(tools, /name: "search_selbu_products"/);
  assert.match(tools, /name: "get_my_orders"/);
  assert.match(tools, /name: "open_selbu_page"/);
  assert.match(tools, /return \{ ok: false, error: "This tool is not available\." \}/);
  assert.doesNotMatch(tools, /delete|refund|payout|charge|payment_intent/i);
});

test("private order tool requires a signed-in identity and scopes orders to that user", () => {
  assert.match(tools, /if \(!userId\) return \{ ok: false/);
  assert.match(tools, /\.eq\("buyer_id", userId\)/);
});

test("product search uses active approved stock and verified customer pricing", () => {
  assert.match(tools, /\.eq\("is_active", true\)/);
  assert.match(tools, /\.eq\("moderation_status", "approved"\)/);
  assert.match(tools, /\.gt\("stock", 0\)/);
  assert.match(tools, /get_selbu_product_customer_prices/);
});

test("navigation is restricted to approved internal routes and seller approval", () => {
  assert.match(tools, /const PAGE_ROUTES/);
  assert.match(tools, /sellerPages\.includes\(page\) && !sellerApproved/);
  assert.match(chat, /message\.navigation\.route\.startsWith\("\/"\)/);
});

test("Groq tool-calling loop is bounded and tool execution is server-side", () => {
  assert.match(route, /tools: SELBU_AGENT_TOOLS/);
  assert.match(route, /for \(let round = 0; round < 3; round \+= 1\)/);
  assert.match(route, /executeSelbuAgentTool\(/);
  assert.match(route, /tool_call_id: call\.id/);
});
