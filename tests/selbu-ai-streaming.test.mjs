import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("src/app/api/ai/chat/route.ts", "utf8");
const chat = fs.readFileSync("src/components/ai/SELBUChat.tsx", "utf8");

test("SELBU AI returns server-sent events instead of waiting for the whole completion", () => {
  assert.match(route, /new ReadableStream<Uint8Array>/);
  assert.match(route, /Content-Type": "text\/event-stream; charset=utf-8/);
  assert.match(route, /Cache-Control": "no-cache, no-transform/);
  assert.match(route, /type: "delta", content: delta\.content/);
  assert.match(route, /type: "done"/);
  assert.match(route, /type: "error"/);
});

test("Groq streamed tool calls are reassembled by tool index before server execution", () => {
  assert.match(route, /stream: true/);
  assert.match(route, /toolCallsByIndex = new Map<number, StreamedToolCall>/);
  assert.match(route, /toolCallsByIndex\.get\(toolDelta\.index\)/);
  assert.match(route, /current\.function\.name \+= toolDelta\.function\.name/);
  assert.match(route, /current\.function\.arguments \+= toolDelta\.function\.arguments/);
  assert.match(route, /sort\(\(\[left\], \[right\]\) => left - right\)/);
  assert.match(route, /executeSelbuAgentTool\(/);
});

test("streamed tool execution preserves the server-side Buyer/Seller access boundary", () => {
  assert.match(route, /toolAccess\.privateAccess \? authenticatedUser\?\.id/);
  assert.match(route, /privateAccess: canReadPrivateAccountData/);
  assert.match(route, /accessContext\?\.sellerRoleActive === true &&\s*accessContext\.sellerStatus === "approved"/);
  assert.match(route, /accessContext\?\.buyerRoleActive === true/);
  assert.match(route, /toolAccess\.sellerApproved/);
  assert.match(route, /toolAccess\.buyerEnabled/);
  assert.match(route, /for \(let round = 0; round < 3; round \+= 1\)/);
  assert.match(route, /for \(const call of generated\.toolCalls\)/);
  assert.doesNotMatch(route, /Promise\.all\(generated\.toolCalls/);
  assert.match(route, /streamCompletion\("none"\)/);
});

test("Groq requests are cancelled with the incoming request signal", () => {
  assert.match(route, /\{ signal: request\.signal \}/);
  assert.match(route, /if \(request\.signal\.aborted\) break/);
});

test("chat UI incrementally renders SSE deltas and validates internal navigation", () => {
  assert.match(chat, /Accept: "text\/event-stream, application\/json"/);
  assert.match(chat, /response\.body\.getReader\(\)/);
  assert.match(chat, /decoder\.decode\(value, \{ stream: true \}\)/);
  assert.match(chat, /event\.type === "delta"/);
  assert.match(chat, /streamedReply \+= event\.content/);
  assert.match(chat, /setMessages\(\(previous\) => previous\.map/);
  assert.match(chat, /route\.startsWith\("\/"\)/);
  assert.match(chat, /!route\.startsWith\("\/\/"\)/);
});

test("chat UI retains JSON compatibility and sends only the last user question", () => {
  assert.match(chat, /Keep compatibility with deterministic JSON answers and older deployments/);
  assert.match(chat, /previousQuestion: messages\.filter\(\(item\) => item\.role === "user"\)\.at\(-1\)\?\.content/);
  assert.doesNotMatch(chat, /history:\s*messages/);
  assert.match(chat, /Anza mazungumzo mapya/);
});
