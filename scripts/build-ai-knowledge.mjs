import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUTPUT = path.join(ROOT, "src/lib/ai/knowledge.generated.ts");

const SKIP = new Set([
  "node_modules", ".next", ".git", ".vscode",
  "api", "auth", "uploads", "storage",
]);

const SECRET = /api[_ -]?key|service[_ -]?role|password|secret|token|private[_ -]?key|gsk_|sk-[a-z0-9]{10,}|eyJ[a-zA-Z0-9_-]{20,}/i;

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP.has(entry.name)) return [];
      return walk(full);
    }
    return /\.(tsx|jsx)$/.test(entry.name) ? [full] : [];
  });
}

function clean(value) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function safeText(value) {
  const text = clean(value);
  if (!text || text.length < 2 || text.length > 180) return null;
  if (SECRET.test(text)) return null;
  if (/[{}$]|process\.env|supabase|select\(|insert\(|update\(/i.test(text)) return null;
  if (/\b(const|let|var|return|import|export|function|async|await|useState|useEffect|set[A-Z][A-Za-z]+)\b|=>|&&|\|\||\?\./i.test(text)) return null;
  if (/^(?:\)|\(|\{|\}|\[|\]|:|;|,|\?)/.test(text)) return null;
  if (/^(className|style|onClick|onChange|key|ref|src|alt)$/i.test(text)) return null;
  return text;
}

function extract(file) {
  const source = fs.readFileSync(file, "utf8");
  const labels = new Set();
  const links = new Set();

  // Maandishi yanayoonekana ndani ya JSX.
  for (const match of source.matchAll(/>([^<>]{2,180})</g)) {
    const value = safeText(match[1]);
    if (value) labels.add(value);
  }

  // Majina na maelezo ya controls zinazoonekana.
  for (const match of source.matchAll(
    /\b(?:placeholder|aria-label|title|alt)\s*=\s*["']([^"']{2,180})["']/g
  )) {
    const value = safeText(match[1]);
    if (value) labels.add(value);
  }

  // Links za ndani tu; hakuna URL za nje.
  for (const match of source.matchAll(/\bhref\s*=\s*["'](\/[^"']*)["']/g)) {
    const href = match[1];
    if (!href.includes("${") && !SECRET.test(href)) links.add(href);
  }

  return {
    file: path.relative(ROOT, file).replaceAll("\\", "/"),
    labels: [...labels].slice(0, 80),
    links: [...links].slice(0, 40),
  };
}

function roleFor(file) {
  const normalized = file.replaceAll("\\", "/");
  // Never index staff/admin/internal workspace copy into customer-facing AI knowledge.
  if (/\/(admin|\(admin\)|customer-care|staff|\(staff\)|internal|private|backoffice)(\/|$)/i.test(normalized)) return "admin";
  if (/\/seller(\/|$)/i.test(normalized) || /\/sell(\/|$)/i.test(normalized)) return "seller";
  if (/\/(account|cart|checkout|orders)(\/|$)/i.test(normalized)) return "buyer";
  return "public";
}

const files = [
  ...walk(path.join(ROOT, "src/app")),
  ...walk(path.join(ROOT, "src/components")),
];

const knowledge = {
  generatedAt: new Date().toISOString(),
  public: [],
  buyer: [],
  seller: [],
  admin: [],
};

for (const file of files) {
  const item = extract(file);
  const role = roleFor(file);
  knowledge[role].push(item);
}

const serialized = JSON.stringify(knowledge, null, 2);

fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
fs.writeFileSync(
  OUTPUT,
  `// Generated automatically. Do not edit manually.\n` +
  `const KNOWLEDGE = ${serialized} as const;\n\n` +
  `function format(items: readonly any[]) {\n` +
  `  return items.map((item) => {\n` +
  `    const parts = [\n` +
  `      "Page/component: " + item.file,\n` +
  `      item.labels.length ? "Visible information: " + item.labels.join(" | ") : "",\n` +
  `      item.links.length ? "Internal links: " + item.links.join(", ") : "",\n` +
  `    ].filter(Boolean);\n` +
  `    return parts.join("\\n");\n` +
  `  }).join("\\n\\n");\n` +
  `}\n\n` +
  `export function getSelbuKnowledge(accountType?: string) {\n` +
  `  const sections = [format(KNOWLEDGE.public).slice(0, 5000)];\n` +
  `  if (accountType === "buyer" || accountType === "both") sections.push(format(KNOWLEDGE.buyer).slice(0, 4000));\n` +
  `  if (accountType === "seller" || accountType === "both") sections.push(format(KNOWLEDGE.seller).slice(0, 5000));\n` +
  `  // Admin knowledge remains withheld until a trusted server-side Admin check is implemented.\n` +
  `  return sections.filter(Boolean).join("\\n\\n").slice(0, 14000);\n` +
  `}\n`
);

console.log("SELBU AI knowledge generated successfully.");
console.log("Public pages:", knowledge.public.length);
console.log("Buyer pages:", knowledge.buyer.length);
console.log("Seller pages:", knowledge.seller.length);
console.log("Admin pages detected:", knowledge.admin.length);
console.log("Output:", path.relative(ROOT, OUTPUT));
