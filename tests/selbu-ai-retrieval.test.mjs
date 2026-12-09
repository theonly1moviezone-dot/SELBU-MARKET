import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("guest SELBU AI receives public knowledge only", async () => {
  const route = await read("../src/app/api/ai/chat/route.ts");
  assert.match(route, /const knowledgeMode = !authenticatedUser\s*\? undefined/);
  assert.match(route, /getSelbuKnowledge\(knowledgeMode\)/);
});

test("live product retrieval runs only for product-intent questions", async () => {
  const route = await read("../src/app/api/ai/chat/route.ts");
  assert.match(route, /function isProductSearchQuestion/);
  assert.match(route, /if \(isProductSearchQuestion\(message\)\)/);
  assert.match(route, /moderation_status", "approved"/);
  assert.match(route, /\.gt\("stock", 0\)/);
});

test("conversation history is bounded, role-filtered and length-limited", async () => {
  const route = await read("../src/app/api/ai/chat/route.ts");
  assert.match(route, /function parseConversationHistory/);
  assert.match(route, /value\.slice\(-8\)/);
  assert.match(route, /item\.role !== "user" && item\.role !== "assistant"/);
  assert.match(route, /content\.length > 1200/);
  assert.match(route, /MAZUNGUMZO YALIYOPITA/);
});

test("both SELBU AI interfaces send bounded conversation history", async () => {
  const floating = await read("../src/components/ai/SELBUChat.tsx");
  const account = await read("../src/app/account/support/ai/page.tsx");
  assert.match(floating, /history: messages\.filter/);
  assert.match(account, /history: messages\.slice\(-8\)/);
});
