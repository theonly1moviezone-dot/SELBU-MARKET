import { execSync } from "node:child_process";
import fs from "node:fs";

const checks = [
  ["DEPENDENCIES", "npm ls --depth=0"],
  ["ESLINT", "npm run lint"],
  ["TYPESCRIPT", "npx tsc --noEmit"],
  ["NEXT BUILD", "npm run build"],
];

const results = [];

console.log("\n========== SELBU MARKET FULL DIAGNOSTIC ==========\n");
console.log("Node:", process.version);
console.log("Platform:", process.platform, process.arch);

for (const [name, command] of checks) {
  console.log(`\n========== ${name} ==========`);

  try {
    const output = execSync(command, {
      encoding: "utf8",
      stdio: ["inherit", "pipe", "pipe"],
      timeout: 600000,
      env: process.env,
    });
    console.log(output || "PASSED");
    results.push({ name, status: "PASSED", output });
  } catch (error) {
    const output =
      (error.stdout?.toString() || "") +
      (error.stderr?.toString() || "");
    console.error(output || error.message);
    results.push({ name, status: "FAILED", output });
  }
}

console.log("\n========== SOURCE FILE SCAN ==========");

function scan(dir) {
  if (!fs.existsSync(dir)) return;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "coverage"].includes(item.name)) continue;
    const full = `${dir}/${item.name}`;
    if (item.isDirectory()) {
      scan(full);
    } else if (/\.(tsx?|jsx?)$/.test(item.name)) {
      const content = fs.readFileSync(full, "utf8");
      if (/^(<<<<<<<|=======|>>>>>>>)/m.test(content)) {
        console.error("MERGE CONFLICT:", full);
        results.push({ name: `MERGE CONFLICT: ${full}`, status: "FAILED" });
      }
      if (/\b(TODO|FIXME)\b/.test(content)) {
        console.log("TODO/FIXME:", full);
      }
    }
  }
}

scan("src");

fs.writeFileSync(
  "site-diagnostic-report.json",
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      results,
      passed: results.filter((item) => item.status === "PASSED").length,
      failed: results.filter((item) => item.status === "FAILED").length,
    },
    null,
    2
  )
);

console.log("\n========== FINAL SUMMARY ==========");
for (const result of results) console.log(`${result.status}: ${result.name}`);
console.log("\nReport saved: site-diagnostic-report.json");

if (results.some((result) => result.status === "FAILED")) {
  process.exitCode = 1;
}
