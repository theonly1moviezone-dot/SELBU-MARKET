import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const baseline = "supabase/migrations/20261209110000_selbu_market_schema_baseline.sql";

test("schema export helper, local runbook and CI agree on the same baseline path", async () => {
  const [workflow, helper, localGuide, audit] = await Promise.all([
    read("../.github/workflows/ci.yml"),
    read("../scripts/export-selbu-schema-baseline.ps1"),
    read("../supabase/LOCAL_DATABASE_SETUP.md"),
    read("../docs/audit/COMBINED-RELEASE-READINESS-2026-12-10.md"),
  ]);

  const normalizedHelper = helper.replaceAll("\\", "/");
  for (const [name, source] of [["CI workflow", workflow], ["PowerShell helper", normalizedHelper], ["local guide", localGuide], ["release audit", audit]]) {
    assert.ok(source.includes(baseline), `${name} must reference the canonical baseline path`);
  }

  assert.match(helper, /db dump --linked --schema public/);
  assert.doesNotMatch(helper, /--data-only|--role-only/);
  assert.doesNotMatch(helper, /& npm\\.cmd exec supabase -- db pull/);
  assert.match(workflow, /db reset/);
  assert.match(localGuide, /db reset/);
});
