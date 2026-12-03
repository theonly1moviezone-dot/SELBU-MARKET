import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "src/lib/ai/knowledge-base.ts");
const source = fs.readFileSync(SOURCE, "utf8");

const required = [
  "SELBU_KNOWLEDGE_VERSION",
  "SELBU_KNOWLEDGE_LAST_VERIFIED",
  "PUBLIC",
  "AUTHENTICATED_USER",
  "ROLE_RESTRICTED",
  "PRIVATE_USER_DATA",
  "SECRET_INTERNAL",
  "PLANNED",
  "PARTIAL",
  "UNAVAILABLE",
  "ACTIVE",
];

const missing = required.filter((value) => !source.includes(value));
if (missing.length) {
  console.error("SELBU AI knowledge validation failed. Missing:", missing.join(", "));
  process.exit(1);
}

const ids = [...source.matchAll(/id:\s*"([^"]+)"/g)].map((match) => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
if (ids.length < 10 || duplicates.length) {
  console.error("Knowledge IDs are missing or duplicated:", [...new Set(duplicates)].join(", "));
  process.exit(1);
}

const forbidden = /(?:gsk_[A-Za-z0-9]{12,}|sk-[A-Za-z0-9]{12,}|SUPABASE_SERVICE_ROLE_KEY|process\.env\.[A-Z0-9_]*(?:KEY|SECRET|TOKEN))/i;
if (forbidden.test(source)) {
  console.error("Potential credential reference found in AI knowledge.");
  process.exit(1);
}

// On pull requests, require an explicit knowledge review whenever platform
// routes, business logic, or migrations change.
const baseRef = process.env.GITHUB_BASE_REF;
if (baseRef) {
  const changed = execFileSync(
    "git",
    ["diff", "--name-only", `origin/${baseRef}...HEAD`],
    { encoding: "utf8" },
  ).split(/\r?\n/).filter(Boolean);
  const implementationChanged = changed.some((file) =>
    /^(src\/app\/|src\/lib\/|supabase\/migrations\/)/.test(file),
  );
  const knowledgeChanged = changed.includes("src/lib/ai/knowledge-base.ts");

  if (implementationChanged && !knowledgeChanged) {
    console.error("Platform implementation changed without updating src/lib/ai/knowledge-base.ts.");
    process.exit(1);
  }
}

console.log("SELBU AI knowledge registry validated.");
console.log("Knowledge records:", ids.length);
console.log("Duplicate IDs: none");
console.log("Credential scan: passed");
console.log("Knowledge drift check:", baseRef ? "passed" : "skipped (local run)");
console.log("Source:", path.relative(ROOT, SOURCE));
console.log("Knowledge is curated and version-controlled; unreviewed UI or user content is never auto-published.");
