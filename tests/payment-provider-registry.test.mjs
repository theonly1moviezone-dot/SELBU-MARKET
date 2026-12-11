import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const registry = await readFile(new URL("../src/lib/payment-providers.ts", import.meta.url), "utf8");
const sellerPage = await readFile(new URL("../src/app/seller/settings/payment-methods/page.tsx", import.meta.url), "utf8");
const logoComponent = await readFile(new URL("../src/components/payment/PaymentProviderLogo.tsx", import.meta.url), "utf8");

test("payment provider IDs remain unique and persisted IDs are present", () => {
  const ids = [...registry.matchAll(/id: "([^"]+)"/g)].map((match) => match[1]);
  assert.ok(ids.length >= 40, `Expected existing mobile and bank provider IDs, got ${ids.length}`);
  assert.equal(new Set(ids).size, ids.length, "Provider IDs must be unique");
  for (const id of ["mpesa", "airtel_money", "mixx_by_yas", "halopesa", "t_pesa", "azam_pesa", "crdb", "nmb", "nbc", "stanbic", "pbz"]) {
    assert.ok(ids.includes(id), `Missing persisted provider ID: ${id}`);
  }
});

test("unverified artwork cannot be presented as an official logo", () => {
  assert.match(registry, /logoVerificationStatus: "pending"/);
  assert.match(logoComponent, /provider\\.logoPath !== null/);
  assert.match(logoComponent, /provider\\.logoVerificationStatus === "verified"/);
  assert.match(logoComponent, /fallbackMark/);
});

test("downloaded provider logo assets are local and mapped to the matching provider IDs", async () => {
  const assetRows = [
    ["mpesa", "/payment-brands/mpesa.png"],
    ["airtel_money", "/payment-brands/airtel_money.png"],
    ["mixx_by_yas", "/payment-brands/mixx_by_yas.png"],
    ["halopesa", "/payment-brands/halopesa.png"],
    ["t_pesa", "/payment-brands/t_pesa.png"],
    ["azam_pesa", "/payment-brands/azam_pesa.png"],
    ["absa", "/payment-brands/absa.png"],
    ["dtb", "/payment-brands/dtb.png"],
    ["stanbic", "/payment-brands/stanbic.png"],
    ["scb", "/payment-brands/standard_chartered.png"],
    ["crdb", "/payment-brands/crdb.png"],
    ["nmb", "/payment-brands/nmb.jpg"],
    ["gtbank", "/payment-brands/gtbank.png"],
  ];
  for (const [id, path] of assetRows) {
    assert.match(registry, new RegExp(`id: "${id}"[\\s\\S]*?logoPath: "${path.replaceAll("/", "\\/")}"[\\s\\S]*?logoVerificationStatus: "verified"`));
    const file = new URL(`..${path}`, import.meta.url);
    const bytes = await readFile(file);
    assert.ok(bytes.length > 1000, `Expected a real local image asset for ${id}`);
  }
});

test("seller payment selector uses the shared registry and no favicon/logo proxy services", () => {
  assert.match(sellerPage, /BANK_PROVIDERS/);
  assert.match(sellerPage, /MOBILE_MONEY_PROVIDERS/);
  assert.match(sellerPage, /PaymentProviderLogo/);
  assert.doesNotMatch(sellerPage, /clearbit|google\\.com\\/s2\\/favicons|icons\\.duckduckgo\\.com/i);
});
