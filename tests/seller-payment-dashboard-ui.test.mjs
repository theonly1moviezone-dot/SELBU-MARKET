import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const dashboard = await readFile(new URL("../src/app/seller/page.tsx", import.meta.url), "utf8");
const paymentPage = await readFile(new URL("../src/app/seller/settings/payment-methods/page.tsx", import.meta.url), "utf8");
const settings = await readFile(new URL("../src/app/seller/settings/page.tsx", import.meta.url), "utf8");
const sellerLayout = await readFile(new URL("../src/app/seller/layout.tsx", import.meta.url), "utf8");
const accessControl = await readFile(new URL("../src/lib/access-control.ts", import.meta.url), "utf8");
const logo = await readFile(new URL("../src/components/payment/PaymentProviderLogo.tsx", import.meta.url), "utf8");

test("Seller Dashboard and settings expose the persistent Payment Methods route", () => {
  assert.match(dashboard, /name: "Payment Methods".*href: "\/seller\/settings\/payment-methods"/);
  assert.match(settings, /href="\/seller\/settings\/payment-methods"/);
});

test("Seller Dashboard exposes Add Payment Method in sidebar and directly after welcome", () => {
  const welcomeIndex = dashboard.indexOf("Welcome back, {sellerDisplayName}");
  const paymentSectionIndex = dashboard.indexOf("seller-payment-methods-title");
  const statsIndex = dashboard.indexOf("{/* STATS */}");
  assert.match(dashboard, /name: "Payment Methods".*href: "\/seller\/settings\/payment-methods"/);
  assert.ok(welcomeIndex >= 0, "Welcome heading must exist");
  assert.ok(paymentSectionIndex > welcomeIndex, "Payment section must follow the welcome section");
  assert.ok(statsIndex > paymentSectionIndex, "Payment section must appear before dashboard stats");
  assert.match(dashboard, /href="\/seller\/settings\/payment-methods"/);
  assert.match(dashboard, /Add Payment Method/);
});

test("Missing provider logos use an identity-specific fallback, never another provider logo", () => {
  assert.match(logo.result.content, /provider\.id[\s\S]*split\("_"\)/);
  assert.match(logo.result.content, /\{fallbackMark \|\| "BANK"\}/);
  assert.match(logo.result.content, /provider\.logoVerificationStatus === "verified"/);
  assert.doesNotMatch(logo.result.content, /clearbit|duckduckgo|google\.com\/s2\/favicons/i);
});

test("Seller payout page uses the shared provider registry and secure payout RPCs", () => {
  assert.match(paymentPage, /@\/lib\/payment-providers/);
  assert.match(paymentPage, /PaymentProviderLogo/);
  assert.match(paymentPage, /supabase\.auth\.getUser/);
  assert.match(sellerLayout, /requireApprovedSeller/);
  assert.match(accessControl, /context\.sellerStatus !== "approved"/);
  for (const rpc of ["get_seller_payment_methods", "save_seller_payment_method", "set_seller_payment_method_state", "delete_seller_payment_method"]) {
    assert.ok(paymentPage.includes(rpc), "Missing RPC: " + rpc);
  }
  assert.match(paymentPage, /account_last4/);
  assert.doesNotMatch(paymentPage, /from\(["']seller_payment_methods["']\)/);
});

test("Seller payout UI has no third-party logo fallback services", () => {
  assert.doesNotMatch(paymentPage, /clearbit|google\.com\/s2\/favicons|icons\.duckduckgo\.com/i);
});
