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
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function safeText(value) {
  const text = clean(value);
  if (!text || text.length < 2 || text.length > 240) return null;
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
  const headings = new Set();
  const links = new Set();

  // Visible JSX copy. Keep it as page evidence, not proof that a workflow completed.
  for (const match of source.matchAll(/>([^<>]{2,240})</g)) {
    const value = safeText(match[1]);
    if (value) labels.add(value);
  }

  // Headings are weighted more strongly during question-aware retrieval.
  for (const match of source.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)) {
    const value = safeText(match[1]);
    if (value) headings.add(value);
  }

  // Visible names and descriptions of controls.
  for (const match of source.matchAll(
    /\b(?:placeholder|aria-label|title|alt)\s*=\s*["']([^"']{2,240})["']/g
  )) {
    const value = safeText(match[1]);
    if (value) labels.add(value);
  }

  // Static page metadata descriptions, when present.
  for (const match of source.matchAll(/\bdescription\s*:\s*["']([^"']{2,240})["']/g)) {
    const value = safeText(match[1]);
    if (value) headings.add(value);
  }

  // Internal links only; never collect environment or external destinations.
  for (const match of source.matchAll(/\bhref\s*=\s*["'](\/[^"']*)["']/g)) {
    const href = match[1];
    if (!href.includes("${") && !SECRET.test(href)) links.add(href);
  }

  return {
    file: path.relative(ROOT, file).replaceAll("\\", "/"),
    headings: [...headings].slice(0, 24),
    labels: [...labels].slice(0, 100),
    links: [...links].slice(0, 50),
  };
}

function roleFor(file) {
  const normalized = file.replaceAll("\\", "/").toLowerCase();
  const segments = normalized.split("/").filter(Boolean);
  const privilegedSegments = new Set([
    "admin", "(admin)", "customer-care", "staff", "(staff)",
    "internal", "private", "backoffice", "account-test",
    "commission-test", "payment-countdown-test", "diagnostics",
    "debug", "__tests__", "tests",
  ]);

  // Exclude privileged and test-only UI wherever it lives, including components.
  if (segments.some((segment) => privilegedSegments.has(segment))) return "admin";
  if (segments.includes("seller")) return "seller";
  // /sell is the seller application/onboarding route, not the private Seller Dashboard.
  if (segments.includes("sell")) return "public";
  if (segments.some((segment) => ["account", "cart", "checkout", "orders"].includes(segment))) return "buyer";
  return "public";
}

const files = [
  ...walk(path.join(ROOT, "src/app")),
  ...walk(path.join(ROOT, "src/components")),
].sort();

const knowledge = {
  public: [],
  buyer: [],
  seller: [],
  admin: [],
};

for (const file of files) {
  const item = extract(file);
  knowledge[roleFor(file)].push(item);
}

const serialized = JSON.stringify(knowledge, null, 2);

fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
fs.writeFileSync(
  OUTPUT,
  `// Generated automatically. Do not edit manually.
const KNOWLEDGE = ${serialized} as const;

const STOP_WORDS = new Set(["na", "ni", "ya", "wa", "za", "kwa", "kwenye", "katika", "hii", "hizo", "hizi", "huyo", "hiyo", "vipi", "nini", "gani", "tafadhali", "naomba", "nataka", "ninataka", "una", "unaweza", "je", "mimi", "yangu", "zangu", "the", "and", "for", "with", "from", "this", "that", "what", "where", "how", "can", "you", "please", "show", "me", "find", "get", "want", "need"]);\n\ntype KnowledgeEntry = {
  file: string;
  headings: readonly string[];
  labels: readonly string[];
  links: readonly string[];
};

function normalize(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^a-z0-9\\s]/g, " ").replace(/\\s+/g, " ").trim();
}

const QUERY_ALIASES: Record<string, readonly string[]> = {
  "kikapu": ["cart", "basket"],
  "cart": ["kikapu", "basket"],
  "oda": ["order", "orders", "tracking", "delivery"],
  "maagizo": ["order", "orders", "tracking", "delivery"],
  "muuzaji": ["seller", "store", "business"],
  "wauzaji": ["sellers", "stores"],
  "mnunuzi": ["buyer", "checkout", "shopping"],
  "wanunuzi": ["buyers", "customers"],
  "malipo": ["payment", "payments", "receipt", "wallet"],
  "risiti": ["receipt", "payment"],
  "marejesho": ["refund", "refunds"],
  "rejesho": ["refund", "refunds"],
  "anwani": ["address", "addresses", "delivery"],
  "msaada": ["support", "customer", "care"],
  "malalamiko": ["complaint", "support", "ticket"],
  "punguzo": ["discount", "offer", "offers"],
  "huduma": ["service", "services", "booking", "provider"],
  "bidhaa": ["product", "products", "catalog", "shop"],
  "stock": ["inventory", "availability"],
  "hesabu": ["summary", "overview", "count"],
  "mapato": ["earnings", "sales", "payout"],
  "kamisheni": ["commission", "payout"],
  "uanachama": ["membership", "premium", "subscription"],
  "usafirishaji": ["delivery", "shipping", "tracking"],
  "kufuta": ["cancel", "cancellation"],
};

function queryTerms(question: string) {
  const tokens = [...new Set(normalize(question).split(" ").filter(
    (word) => word.length > 2 && !STOP_WORDS.has(word)
  ))];
  return [...new Set(tokens.flatMap((term) => [
    term,
    ...(QUERY_ALIASES[term] ?? []),
  ]))].slice(0, 24);
}

function scoreEntry(entry: KnowledgeEntry, terms: string[]) {
  const pathText = normalize(entry.file);
  const headingText = normalize(entry.headings.join(" "));
  const labelText = normalize(entry.labels.join(" "));
  return terms.reduce((score, term) =>
    score + (pathText.includes(term) ? 5 : 0)
      + (headingText.includes(term) ? 3 : 0)
      + (labelText.includes(term) ? 1 : 0), 0);
}

function formatEntry(item: KnowledgeEntry) {
  return [
    "Source page: " + item.file,
    item.headings.length ? "Page purpose/headings: " + item.headings.join(" | ") : "",
    item.labels.length ? "Visible interface text: " + item.labels.join(" | ") : "",
    item.links.length ? "Internal navigation links: " + item.links.join(", ") : "",
  ].filter(Boolean).join("\\n");
}

function selectRelevant(items: readonly KnowledgeEntry[], terms: string[], maxChars: number) {
  const ranked = items.map((item, index) => ({
    item,
    index,
    score: terms.length ? scoreEntry(item, terms) : 0,
  })).sort((a, b) => b.score - a.score || a.index - b.index);

  const output: string[] = [];
  let used = 0;
  for (const entry of ranked) {
    if (output.length >= 24) break;
    if (terms.length && entry.score === 0) continue;
    const formatted = formatEntry(entry.item);
    if (used + formatted.length + 2 > maxChars) continue;
    output.push(formatted);
    used += formatted.length + 2;
  }
  return output;
}

export function getSelbuKnowledge(accountType?: string, question = "") {
  const terms = queryTerms(question);
  const sections = [
    "PUBLIC WEBSITE KNOWLEDGE",
    ...selectRelevant(KNOWLEDGE.public, terms, 10000),
  ];

  if (accountType === "buyer" || accountType === "both") {
    sections.push("BUYER WEBSITE KNOWLEDGE",
      ...selectRelevant(KNOWLEDGE.buyer, terms, 8000));
  }
  if (accountType === "seller" || accountType === "both") {
    sections.push("SELLER WEBSITE KNOWLEDGE",
      ...selectRelevant(KNOWLEDGE.seller, terms, 8000));
  }

  // Separate budgets preserve relevant account-specific pages; admin/staff knowledge is excluded.
  return sections.join("\\n\\n");
}
`
);

console.log("SELBU AI knowledge generated successfully.");
console.log("Public pages:", knowledge.public.length);
console.log("Buyer pages:", knowledge.buyer.length);
console.log("Seller pages:", knowledge.seller.length);
console.log("Admin pages detected (excluded):", knowledge.admin.length);
console.log("Output:", path.relative(ROOT, OUTPUT));
