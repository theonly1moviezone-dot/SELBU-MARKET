import { execSync } from "node:child_process";
import fs from "node:fs";

const checks = [
  ["DEPENDENCIES", "npm ls --depth=0"],
  ["TYPESCRIPT", "npx tsc --noEmit"],
  ["NEXT BUILD", "npm run build"],
];

const results = [];

console.log("\n========== SELBU MARKET FULL DIAGNOSTIC ==========\n");

for (const [name, command] of checks) {
  console.log(`\n\n========== ${name} ==========\n`);

  try {
    const output = execSync(command, {
      encoding: "utf8",
      stdio: ["inherit", "pipe", "pipe"],
      timeout: 300000,
    });

    console.log(output || "PASSED");
    results.push({ name, status: "PASSED", output });
  } catch (error) {
    const output =
      (error.stdout?.toString() || "") +
      (error.stderr?.toString() || "");

    console.log(output || error.message);
    results.push({ name, status: "FAILED", output });
  }
}

console.log("\n========== SOURCE FILE SCAN ==========\n");

function scan(dir) {
  if (!fs.existsSync(dir)) return;

  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git"].includes(item.name)) continue;

    const full = `${dir}/${item.name}`;

    if (item.isDirectory()) {
      scan(full);
    } else if (/\.(tsx?|jsx?)$/.test(item.name)) {
      const content = fs.readFileSync(full, "utf8");

      if (/^(<<<<<<<|=======|>>>>>>>)/m.test(content)) {
        console.log("MERGE CONFLICT:", full);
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
  JSON.stringify(results, null, 2)
);

console.log("\n========== FINAL SUMMARY ==========\n");

for (const result of results) {
  console.log(`${result.status}: ${result.name}`);
}

console.log("\nReport saved: site-diagnostic-report.json");
