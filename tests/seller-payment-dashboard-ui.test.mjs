import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const dashboard = await readFile(new URL("../src/app/seller/page.tsx", import.meta.url), "utf8");
const paymentPage = await readFile(new URL("../src/app/seller/settings/payment-methods/page.tsx", import.meta.url), "utf8");
const settings = await readFile(new URL("../src/app/seller/settings/page.tsx", import.meta.url), "utf8");
const sellerLayout = await readFile(new URL("../src/app/seller/layout.tsx", import.meta.url), "utf8");
const accessControl = await readFile(new URL("../src/lib/access-control.ts", import.meta.url), "utf8");

test("Seller Dashboard and settings expose the persistent Payment Methods route", () => {
  assert.match(dashboard, /name: "Payment Methods".*href: "\/seller\/settings\/payment-methods"/);
  assert.match(settings, /href="\/seller\/settings\/payment-methods"/);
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
