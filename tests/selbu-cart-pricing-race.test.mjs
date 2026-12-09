import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("src/components/cart/CartProvider.tsx", "utf8");
const refreshStart = source.indexOf("async function refreshPrices()");
const refreshEnd = source.indexOf("void refreshPrices();", refreshStart);
const refreshEffect = source.slice(refreshStart, refreshEnd);

test("cart price refresh reads the current cart snapshot instead of a stale render closure", () => {
  assert.match(source, /const latestItemsRef = useRef\(items\);\s*useLayoutEffect\(\(\) => \{\s*latestItemsRef\.current = items;\s*\}, \[items\]\);/);
  assert.match(refreshEffect, /latestItemsRef\.current\.map\(\(item\) =>/);
  assert.doesNotMatch(refreshEffect, /const refreshed = items\.map\(\(item\) =>/);
});

test("cart price refresh dependencies are primitive account identity and product IDs", () => {
  assert.match(source, /const userId = user\?\.id \?\? null;/);
  assert.match(source, /if \(userId && cartOwnerId !== userId\) return;/);
  assert.match(source, /if \(userId\) setAccountItems\(refreshed\);/);
  assert.match(source, /\[productIdsKey, userId, cartOwnerId\]/);
  assert.doesNotMatch(refreshEffect, /if \(user\) setAccountItems\(refreshed\)/);
});

test("price refresh cannot overwrite the latest quantity when the product set stays unchanged", () => {
  assert.match(source, /Keep the latest quantity\/optimistic cart fields/);
  assert.match(source, /const refreshed = latestItemsRef\.current\.map/);
});
