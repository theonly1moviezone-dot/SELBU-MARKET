import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationPath = new URL("../supabase/legacy-migrations/20261205180000_marketplace_reliability_hardening.sql", import.meta.url);
const quantityPath = new URL("../src/lib/product-quantity.ts", import.meta.url);

test("Animals & Plants supports the expanded unit vocabulary without changing stock column types", async () => {
  const sql = await readFile(migrationPath, "utf8");
  for (const unit of ["sack", "bundle", "plant", "animal", "other"]) {
    assert.match(sql, new RegExp(`'${unit}'`));
  }
  assert.match(sql, /Stock remains an integer/);
  assert.doesNotMatch(sql, /ALTER\s+COLUMN\s+stock\s+TYPE/i);
});

test("service booking expiry has separate provider and payment deadlines", async () => {
  const sql = await readFile(migrationPath, "utf8");
  assert.match(sql, /provider_response_expires_at/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS provider_response_expires_at timestamptz,\s*ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz;/);
  assert.match(sql, /ALTER COLUMN provider_response_expires_at\s+SET DEFAULT/);
  assert.match(sql, /payment_expires_at/);
  assert.match(sql, /interval '24 hours'/);
  assert.match(sql, /interval '30 minutes'/);
  assert.match(sql, /expire_pending_service_bookings_v1/);
});

test("service booking expiry never marks payments paid or issues money movement", async () => {
  const sql = await readFile(migrationPath, "utf8");
  const start = sql.indexOf("CREATE OR REPLACE FUNCTION public.expire_pending_service_bookings_v1()");
  const end = sql.indexOf("$function$;", start) + "$function$;".length;
  const body = sql.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(body, /payment_status\s*=\s*'paid'/i);
  assert.doesNotMatch(body, /refund|payout|transfer|ledger/i);
  assert.match(body, /status = 'cancelled'/);
});

test("expiry job is conditional on an already-installed pg_cron extension", async () => {
  const sql = await readFile(migrationPath, "utf8");
  assert.match(sql, /to_regclass\('cron\.job'\)/);
  assert.match(sql, /selbu-expire-service-bookings/);
  assert.doesNotMatch(sql, /CREATE EXTENSION/i);
});

test("quantity labels cover the additional animal and plant units", async () => {
  const source = await readFile(quantityPath, "utf8");
  for (const [unit, label] of [["sack", "gunia"], ["bundle", "mafungu"], ["plant", "mmea"], ["animal", "mnyama"], ["other", "kipimo kingine"]]) {
    assert.ok(source.includes(`${unit}: "${label}"`), `Missing ${unit} label`);
  }
});
