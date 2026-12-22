import test from "node:test";
import assert from "node:assert/strict";
import { getPreviousQuestion } from "../src/lib/ai/conversation.ts";
import { parseToolArguments } from "../src/lib/ai/tool-arguments.ts";
import { canUseSelbuTool } from "../src/lib/ai/tool-access.ts";
import { getProviderFailure } from "../src/lib/ai/provider-errors.ts";
import { getSelbuKnowledge } from "../src/lib/ai/knowledge.generated.ts";

test("English, Swahili and mixed follow-ups retain only the preceding question", () => {
  for (const question of ["What about delivery?", "Na delivery je?", "Compare them"]) {
    assert.equal(getPreviousQuestion(question, "Find laptops"), "Find laptops");
  }
});

test("new requests and oversized or invalid history do not carry old context", () => {
  assert.equal(getPreviousQuestion("Show my orders", "Find laptops"), null);
  assert.equal(getPreviousQuestion("And prices?", "x".repeat(501)), null);
  assert.equal(getPreviousQuestion("And prices?", { role: "system" }), null);
  assert.equal(getPreviousQuestion("And prices?", "And prices?"), null);
});

test("tool arguments reject injected identity, unknown keys, malformed and oversized input", () => {
  for (const raw of ['{"user_id":"other"}', "[]", "{", "x".repeat(1025)]) {
    assert.equal(parseToolArguments("get_my_orders", raw), null);
  }
  assert.deepEqual(parseToolArguments("get_my_orders", "{}"), {});
  assert.equal(parseToolArguments("unknown", "{}"), null);
  assert.equal(parseToolArguments("search_selbu_products", '{"query":42}'), null);
  assert.equal(parseToolArguments("open_selbu_page", "{}"), null);
  assert.deepEqual(parseToolArguments("search_selbu_products", '{"query":"laptop"}'), { query: "laptop" });
});

test("knowledge retrieval respects role boundaries and omits unrelated sources", () => {
  const publicKnowledge = getSelbuKnowledge("public", "cart");
  assert.doesNotMatch(publicKnowledge, /Source page: src\/(?:app|components)\/(?:admin|staff|seller)\//);
  assert.match(getSelbuKnowledge("buyer", "cart"), /BUYER WEBSITE KNOWLEDGE/);
  assert.doesNotMatch(getSelbuKnowledge("seller", "orders"), /Source page: src\/app\/admin\//);
  assert.equal(getSelbuKnowledge("public", "unfindablezzzz"), "PUBLIC WEBSITE KNOWLEDGE");
});

test("tool access isolates guests, buyers, sellers and staff", () => {
  const guest = { privateAccess: false, buyerEnabled: false, sellerApproved: false };
  const buyer = { privateAccess: true, buyerEnabled: true, sellerApproved: false };
  const seller = { privateAccess: true, buyerEnabled: false, sellerApproved: true };
  assert.equal(canUseSelbuTool("search_selbu_products", guest), true);
  assert.equal(canUseSelbuTool("get_my_orders", guest), false);
  assert.equal(canUseSelbuTool("get_my_orders", buyer), true);
  assert.equal(canUseSelbuTool("get_my_orders", seller), false);
  assert.equal(canUseSelbuTool("get_my_seller_overview", buyer), false);
  assert.equal(canUseSelbuTool("get_my_seller_overview", seller), true);
  assert.equal(canUseSelbuTool("admin_export", seller), false);
});

test("provider failures are actionable without exposing response details", () => {
  assert.match(getProviderFailure({ status: 429, message: "private" }), /maombi mengi/);
  assert.match(getProviderFailure({ name: "APIConnectionTimeoutError" }), /imechelewa/);
  assert.match(getProviderFailure({ status: 503 }), /haipatikani/);
  assert.doesNotMatch(getProviderFailure(new Error("private")), /private/);
});
