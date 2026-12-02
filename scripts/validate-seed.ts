/* Validates every data/seed/*.json against the teardown schema and checks
 * evidence references. Run: pnpm validate:seed */
import fs from "node:fs";
import path from "node:path";
import { TeardownSchema } from "../src/lib/schema";
import { overallScore, tierDays, lockInScore, groundingRatio } from "../src/lib/scoring";

const dir = path.join(process.cwd(), "data", "seed");
let failed = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const r = TeardownSchema.safeParse(raw);
  if (!r.success) {
    failed++;
    console.log(`✗ ${f}\n  ${r.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n  ")}`);
    continue;
  }
  const t = r.data;
  const problems: string[] = [];
  if (t.slug + ".json" !== f) problems.push(`slug "${t.slug}" does not match filename`);
  const factIds = new Set(t.facts.map((x) => x.id));
  const sourceIds = new Set(t.sources.map((x) => x.id));
  const refs: string[] = [
    ...Object.values(t.dimensions).flatMap((d) => d.evidence),
    ...t.hardProblems.flatMap((h) => h.evidence),
    ...t.stack.flatMap((s) => s.evidence),
    ...t.platforms.flatMap((p) => p.evidence),
    ...Object.values(t.lockIn).flatMap((l) => l.evidence),
  ];
  for (const ref of refs) if (!factIds.has(ref)) problems.push(`dangling evidence ref ${ref}`);
  for (const fact of t.facts) {
    if (fact.sourceId && !sourceIds.has(fact.sourceId)) problems.push(`fact ${fact.id} → unknown source ${fact.sourceId}`);
    if (fact.label !== "inferred" && !fact.sourceId) problems.push(`fact ${fact.id} is ${fact.label} but has no sourceId`);
  }
  for (const s of t.stack) if (s.label !== "inferred" && s.evidence.length === 0) problems.push(`stack "${s.layer}" is ${s.label} without evidence`);
  const ids = t.components.map((c) => c.id);
  if (new Set(ids).size !== ids.length) problems.push("duplicate component ids");
  if (!t.components.some((c) => c.tier === "core")) problems.push("no core components");
  const status = problems.length ? "!" : "✓";
  if (problems.length) failed++;
  console.log(
    `${status} ${f.padEnd(22)} ${overallScore(t)}/5  core ${tierDays(t, "core").join("–")}d  mvp ${tierDays(t, "mvp").join("–")}d  portability ${lockInScore(t) ?? "n/a"}  grounded ${(groundingRatio(t) * 100).toFixed(0)}%  facts ${t.facts.length}`,
  );
  for (const p of problems) console.log(`    - ${p}`);
}
process.exit(failed ? 1 : 0);
