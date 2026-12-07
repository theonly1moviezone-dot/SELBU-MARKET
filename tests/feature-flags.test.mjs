import test from "node:test";
import assert from "node:assert/strict";
import { SELBU_FEATURES, isSelbuFeatureEnabled } from "../src/lib/feature-flags.ts";

test("all optional SELBU integrations default to disabled", () => {
  assert.deepEqual(Object.values(SELBU_FEATURES), Array(8).fill(false));
});
test("feature switches require the exact true value", () => {
  assert.equal(isSelbuFeatureEnabled("orderChat"), false);
  assert.equal(isSelbuFeatureEnabled("paymentGateway"), false);
});
