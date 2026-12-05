import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectMarketplaceText,
  validateProductListingText,
} from "../src/lib/policy-enforcement.ts";

test("accepts ordinary product descriptions", () => {
  assert.deepEqual(
    inspectMarketplaceText("Laptop nzuri yenye RAM 8GB na SSD 256GB, hali ni mpya."),
    []
  );
});

test("detects a written email address", () => {
  assert.ok(inspectMarketplaceText("Wasiliana: seller@example.com").some((item) => item.code === "email"));
});

test("detects Tanzanian mobile numbers", () => {
  assert.ok(inspectMarketplaceText("Piga 0712345678").some((item) => item.code === "phone"));
  assert.ok(inspectMarketplaceText("WhatsApp +255 712 345 678").some((item) => item.code === "phone"));
});

test("detects external contact links", () => {
  assert.ok(inspectMarketplaceText("Tazama https://example.com").some((item) => item.code === "external_link"));
});

test("detects social handles", () => {
  assert.ok(inspectMarketplaceText("Instagram @seller_store").some((item) => item.code === "social_handle"));
});

test("detects off-platform payment instructions", () => {
  assert.ok(inspectMarketplaceText("Tuma pesa kwenye namba ya M-Pesa").some((item) => item.code === "off_platform_payment"));
});

test("validates both product name and description together", () => {
  const findings = validateProductListingText("Simu mpya", "Piga 0712345678 kwa maelezo zaidi.");
  assert.ok(findings.some((item) => item.code === "phone"));
});
