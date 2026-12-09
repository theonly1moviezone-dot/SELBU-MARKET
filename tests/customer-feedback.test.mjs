import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/legacy-migrations/20261208120000_customer_feedback.sql", "utf8");
const page = readFileSync("src/app/account/feedback/page.tsx", "utf8");
const account = readFileSync("src/app/account/AccountClient.tsx", "utf8");

test("feedback is stored independently from Customer Care", () => {
  assert.match(migration, /create table if not exists public\.customer_feedback/i);
  assert.doesNotMatch(migration, /customer_support_requests/i);
  assert.match(page, /customer_feedback_submit_v1/);
});

test("feedback writes are authenticated and rate limited in the database", () => {
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /v_recent_count >= 5/);
  assert.match(migration, /interval '10 minutes'/);
  assert.match(migration, /revoke all on function public\.customer_feedback_submit_v1/);
});

test("buyer can see only own feedback and submit with the agreed length", () => {
  assert.match(migration, /using \(user_id = \(select auth\.uid\(\)\)\)/);
  assert.match(migration, /between 10 and 3000/);
  assert.match(page, /maxLength=\{3000\}/);
  assert.match(page, /minLength=\{10\}/);
});

test("account navigation exposes a dedicated feedback page", () => {
  assert.match(account, /\/account\/feedback/);
  assert.match(page, /Share Your Feedback/);
  assert.match(page, /Send Feedback/);
});
