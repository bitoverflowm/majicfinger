#!/usr/bin/env node
/**
 * Jarvis QA coverage harness.
 *   node --import ./scripts/register-alias.mjs ./scripts/jarvis-qa-coverage.mjs
 *   node --import ./scripts/register-alias.mjs ./scripts/jarvis-qa-coverage.mjs --write
 *
 * Exit 0 when honesty holds and no QA row failed. Pending gates are expected
 * at the architecture checkpoint and are not treated as pass.
 */
import { writeFileSync } from "node:fs";
import { runQaCoverage } from "../src/lib/jarvis/qa/coverage.js";

const write = process.argv.includes("--write");
const report = await runQaCoverage();

function printGroup(title, rows) {
  console.log(`\n${title}`);
  for (const row of rows) {
    const label = row.id || `gate-${row.gate}`;
    const extra = row.reason || row.detail || "";
    console.log(`  ${row.status.padEnd(7)} ${label}${extra ? `  ${extra}` : ""}`);
  }
}

console.log("Jarvis QA coverage");
console.log(`checkpoint ${report.checkpoint}  base ${report.branchBase}`);
console.log(
  `pass ${report.summary.pass}  fail ${report.summary.fail}  pending ${report.summary.pending}  total ${report.summary.total}`,
);
printGroup("Honesty / fixtures", report.honestyChecks);
printGroup("Section 13 gates", report.gates);
printGroup("Security contract", report.security.contract);
printGroup("Security runtime", report.security.runtime);
printGroup("Product regressions", report.product);
printGroup(
  "Baseline failures (documented separately)",
  report.baseline.failures.map((row) => ({
    id: row.id,
    status: row.result,
    reason: `${row.kind}: ${row.command}`,
  })),
);

if (write) {
  const out = new URL("../docs/JARVIS_QA_COVERAGE.json", import.meta.url);
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nwrote ${out.pathname}`);
}

try {
  const mongoose = (await import("mongoose")).default;
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
} catch {
  // Coverage still reports if Mongo was never opened.
}

if (report.falsePasses.length || report.summary.fail) {
  process.exit(1);
}
