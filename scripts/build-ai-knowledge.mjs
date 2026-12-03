import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "src/lib/ai/knowledge-base.ts");
const source = fs.readFileSync(SOURCE, "utf8");

const required = [
  "SELBU_KNOWLEDGE_VERSION",
  "SELBU_KNOWLEDGE_LAST_VERIFIED",
  "PUBLIC",
  "AUTHENTICATED_USER",
  "APPROVED_SELLER",
  "PRIVATE_USER_DATA",
  "SECRET_INTERNAL",
  "PLANNED",
  "PARTIAL",
  "UNAVAILABLE",
];

const missing = required.filter((value) => !source.includes(value));
if (missing.length) {
  console.error("SELBU AI knowledge validation failed. Missing:", missing.join(", "));
  process.exit(1);
}

const ids = [...source.matchAll(/id:\s*"([^"]+)"/g)].map((match) => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
if (duplicates.length) {
  console.error("Duplicate knowledge IDs:", [...new Set(duplicates)].join(", "));
  process.exit(1);
}

const forbidden = /(?:gsk_[A-Za-z0-9]{12,}|sk-[A-Za-z0-9]{12,}|service_role|SUPABASE_SERVICE_ROLE_KEY|process\.env\.[A-Z0-9_]*(?:KEY|SECRET|TOKEN))/i;
if (forbidden.test(source)) {
  console.error("Potential secret or internal credential reference found in AI knowledge.");
  process.exit(1);
}

console.log("SELBU AI knowledge registry validated.");
console.log("Knowledge records:", ids.length);
console.log("Duplicate IDs: none");
console.log("Secret scan: passed");
console.log("Source:", path.relative(ROOT, SOURCE));
console.log("Note: This validates curated knowledge; it does not scrape UI or auto-publish unreviewed content.");
