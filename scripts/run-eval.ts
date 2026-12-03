/* Runs the Rebuildable deterministic evaluation harness over data/seed/*.json
 * and the 8 adversarial grounding stress tests, writes data/evals/latest.json,
 * prints a summary table, and exits non-zero on any regression.
 * Run: pnpm eval (or npx tsx scripts/run-eval.ts) */
import fs from "node:fs";
import path from "node:path";
import {
  evaluateCatalog,
  loadSeedTeardowns,
  MODEL_BENCHMARKS,
  runGroundingStressTests,
  type EvalReport,
} from "../src/lib/evals";

const cwd = process.cwd();
const teardowns = loadSeedTeardowns(cwd);
const catalog = evaluateCatalog(teardowns);
const groundingStress = runGroundingStressTests();

const report: EvalReport = {
  version: 1,
  generatedAt: new Date().toISOString(),
  catalog,
  groundingStress,
  modelBenchmarks: MODEL_BENCHMARKS,
};

const outDir = path.join(cwd, "data", "evals");
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "latest.json");
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

console.log(`Rebuildable Evaluation Harness · ${report.generatedAt}`);
console.log("─".repeat(88));
console.log(
  `Catalog (${catalog.totalTeardowns} products): schema ${catalog.schemaPassRate}% (${catalog.schemaPassCount}/${catalog.totalTeardowns}) · grounding ${catalog.avgGroundedPct}% (${catalog.groundedFacts}/${catalog.totalFacts}) · dangling ${catalog.totalDanglingRefs} · score drift ${catalog.maxScoreVariance.toFixed(2)}`,
);
console.log(
  `Spread: difficulty ${catalog.scoreSpread.min ?? "n/a"}–${catalog.scoreSpread.max ?? "n/a"}/5 (${catalog.scoreSpread.distinctScores.join(", ")}) · portability ${catalog.portabilitySpread.min ?? "n/a"}–${catalog.portabilitySpread.max ?? "n/a"}/10 · tier monotonic ${catalog.tierMonotonicCount}/${catalog.totalTeardowns}`,
);
console.log("");

console.log(
  `${"Product".padEnd(16)} ${"Schema".padEnd(8)} ${"Score".padEnd(7)} ${"Core".padEnd(9)} ${"MVP".padEnd(10)} ${"Parity".padEnd(10)} ${"Ground".padEnd(8)} ${"Facts".padEnd(7)} ${"Mono".padEnd(6)} Dangling`,
);
console.log("─".repeat(88));
for (const r of catalog.results) {
  const core = `${r.coreDays[0]}–${r.coreDays[1]}d`;
  const mvp = `${r.mvpDays[0]}–${r.mvpDays[1]}d`;
  const parity = `${r.parityDays[0]}–${r.parityDays[1]}d`;
  console.log(
    `${r.slug.padEnd(16)} ${(r.schemaValid ? "pass" : "FAIL").padEnd(8)} ${`${r.score}/5`.padEnd(7)} ${core.padEnd(9)} ${mvp.padEnd(10)} ${parity.padEnd(10)} ${`${r.groundedPct}%`.padEnd(8)} ${String(r.factCount).padEnd(7)} ${(r.tierMonotonic ? "ok" : "FAIL").padEnd(6)} ${r.danglingRefCount}`,
  );
  for (const err of r.schemaErrors) console.log(`  schema error: ${err}`);
  for (const ref of r.danglingFactRefs) console.log(`  dangling fact ref: ${ref}`);
  for (const ref of r.danglingSourceRefs) console.log(`  dangling source ref: ${ref}`);
}

console.log("");
console.log(
  `Adversarial Grounding Stress Tests (${groundingStress.passed}/${groundingStress.total} passed · precision ${groundingStress.precision}% · recall ${groundingStress.recall}%):`,
);
console.log("─".repeat(88));
console.log(`${"Test case".padEnd(32)} ${"Expected".padEnd(16)} ${"Actual".padEnd(16)} Result`);
console.log("─".repeat(88));
for (const c of groundingStress.cases) {
  console.log(
    `${c.name.padEnd(32)} ${c.expectedAction.padEnd(16)} ${c.actualAction.padEnd(16)} ${c.passed ? "PASS" : "FAIL"}`,
  );
}
console.log("─".repeat(88));
console.log(`Snapshot saved to ${path.relative(cwd, outPath)}`);

const failed =
  catalog.totalTeardowns === 0 ||
  catalog.schemaPassRate < 100 ||
  groundingStress.passRate < 100 ||
  catalog.totalDanglingRefs > 0;

if (failed) {
  console.error("Eval harness failed gating checks.");
  process.exit(1);
}
process.exit(0);
