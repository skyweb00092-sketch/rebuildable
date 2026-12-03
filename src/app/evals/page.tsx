import type { Metadata } from "next";
import Link from "next/link";
import { loadLatestEvalReport, type GroundingAction } from "@/lib/evals";
import { fmtRange } from "@/lib/scoring";
import { fmtDate } from "@/lib/site";
import { DScore, MonoLogo } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Evaluation scorecard",
  description:
    "Public automated evaluation scorecard for Rebuildable: schema compliance, citation grounding, adversarial hallucination tests, deterministic scoring stability, and provider token cost profiles.",
};

const ACTION_LABEL: Record<GroundingAction, string> = {
  keep: "keep grounded",
  downgrade: "downgrade -> inferred",
  strip_ref: "strip dangling ref",
  passthrough: "inferred passthrough",
  fallback_keep: "source fallback keep",
};

function fmtUsd(n: number): string {
  if (n === 0) return "$0.000";
  return `$${n.toFixed(4)}`;
}

export default function EvalsPage() {
  const report = loadLatestEvalReport();
  const { catalog, groundingStress, modelBenchmarks } = report;

  return (
    <section className="section">
      <div className="container">
        {/* Clean page header — no uppercase kickers or card wrappers */}
        <header style={{ marginBottom: 28 }}>
          <h1 className="h1">Evaluation scorecard</h1>
          <p className="lede" style={{ marginTop: 10 }}>
            Automated verification of schema integrity, citation grounding, adversarial hallucination defense, and deterministic scoring across the Rebuildable catalog.
          </p>
          <div className="row tiny faint" style={{ marginTop: 12, gap: 12 }}>
            <span className="num">Snapshot {fmtDate(report.generatedAt)}</span>
            <span>·</span>
            <span className="num">{catalog.totalTeardowns} golden teardowns</span>
            <span>·</span>
            <span className="num">{groundingStress.total} stress tests</span>
            <span>·</span>
            <Link href="/api/v1/evals" className="link mono">
              GET /api/v1/evals
            </Link>
          </div>
        </header>

        {/* Hairline 4-column stat strip */}
        <div
          className="stat-strip"
          style={{
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            marginBottom: 44,
          }}
        >
          <div className="stat-cell">
            <div className="tiny faint">Schema validity</div>
            <div className="num" style={{ fontSize: "1.75rem", fontWeight: 500, marginTop: 4 }}>
              {catalog.schemaPassRate}%
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              <span className="num">{catalog.schemaPassCount}/{catalog.totalTeardowns}</span> strict Zod passes
            </div>
          </div>

          <div className="stat-cell">
            <div className="tiny faint">Citation grounding</div>
            <div className="num" style={{ fontSize: "1.75rem", fontWeight: 500, marginTop: 4 }}>
              {catalog.avgGroundedPct}%
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              <span className="num">{catalog.groundedFacts}/{catalog.totalFacts}</span> facts backed ·{" "}
              <span className="num">{catalog.totalDanglingRefs}</span> dangling
            </div>
          </div>

          <div className="stat-cell">
            <div className="tiny faint">Hallucination catch rate</div>
            <div className="num" style={{ fontSize: "1.75rem", fontWeight: 500, marginTop: 4 }}>
              {groundingStress.catchRate}%
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              Precision <span className="num">{groundingStress.precision}%</span> · Recall{" "}
              <span className="num">{groundingStress.recall}%</span> ({groundingStress.passed}/{groundingStress.total})
            </div>
          </div>

          <div className="stat-cell">
            <div className="tiny faint">Deterministic score variance</div>
            <div className="num" style={{ fontSize: "1.75rem", fontWeight: 500, marginTop: 4 }}>
              {catalog.maxScoreVariance.toFixed(2)}
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              3× repeat run across scores &amp; tier days
            </div>
          </div>
        </div>

        <div className="stack" style={{ "--gap": "48px" } as React.CSSProperties}>
          {/* 1. Adversarial Grounding Verifier Stress Tests */}
          <section id="grounding-stress">
            <div className="section-head">
              <div>
                <h2 className="h2">Adversarial grounding verifier stress tests</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  Checks the 45% token-overlap threshold, negation polarity guard, missing-source fallback, and dangling reference cleanup.
                </p>
              </div>
              <span className={`tag ${groundingStress.failed === 0 ? "observed" : "accent"}`}>
                {groundingStress.passed}/{groundingStress.total} passing
              </span>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Test case</th>
                    <th>Scenario</th>
                    <th>Expected action</th>
                    <th>Actual action</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {groundingStress.cases.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                        <div className="tiny faint">{c.isAdversarial ? "adversarial" : "boundary"}</div>
                      </td>
                      <td className="small muted">
                        {c.scenario}
                        {c.overlapRatio !== null && (
                          <span className="tiny faint num" style={{ display: "block", marginTop: 2 }}>
                            Token overlap: {(c.overlapRatio * 100).toFixed(0)}%
                          </span>
                        )}
                      </td>
                      <td>
                        <span className="tag stated">{ACTION_LABEL[c.expectedAction]}</span>
                      </td>
                      <td>
                        <span className={`tag ${c.actualAction === c.expectedAction ? "observed" : "accent"}`}>
                          {ACTION_LABEL[c.actualAction]}
                        </span>
                      </td>
                      <td>
                        <span className={`tag ${c.passed ? "observed" : "accent"}`}>{c.passed ? "pass" : "fail"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. Golden Benchmark Catalog Coverage */}
          <section id="catalog-coverage">
            <div className="section-head">
              <div>
                <h2 className="h2">Golden benchmark catalog coverage</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  Difficulty spread{" "}
                  <span className="num">
                    {catalog.scoreSpread.min ?? "n/a"}–{catalog.scoreSpread.max ?? "n/a"}/5
                  </span>{" "}
                  · Portability spread{" "}
                  <span className="num">
                    {catalog.portabilitySpread.min ?? "n/a"}–{catalog.portabilitySpread.max ?? "n/a"}/10
                  </span>{" "}
                  · Tier monotonicity{" "}
                  <span className="num">
                    {catalog.tierMonotonicCount}/{catalog.totalTeardowns}
                  </span>
                </p>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {(["1", "2", "3", "4", "5"] as const).map((bucket) => (
                  <span key={bucket} className="tag">
                    {bucket}/5: {catalog.scoreSpread.histogram[bucket]}
                  </span>
                ))}
              </div>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Schema</th>
                    <th>Grounded</th>
                    <th>Facts</th>
                    <th>Score</th>
                    <th>Core / MVP / Parity</th>
                    <th>Tier monotonic</th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.results.map((r) => (
                    <tr key={r.slug}>
                      <td>
                        <Link href={`/${r.slug}`} className="row" style={{ gap: 9 }}>
                          <MonoLogo name={r.name} size={26} />
                          <span>
                            <strong>{r.name}</strong>
                            <span className="tiny faint" style={{ display: "block" }}>
                              {r.category} · {r.sourceCount} sources
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <span className={`tag ${r.schemaValid ? "observed" : "accent"}`}>
                          {r.schemaValid ? "valid" : "invalid"}
                        </span>
                      </td>
                      <td className="num">
                        <strong>{r.groundedPct}%</strong>
                        {r.danglingRefCount > 0 && (
                          <span className="tiny" style={{ color: "var(--accent)", display: "block" }}>
                            {r.danglingRefCount} dangling
                          </span>
                        )}
                      </td>
                      <td className="num">{r.factCount}</td>
                      <td>
                        <DScore score={r.score} />
                      </td>
                      <td className="num small">
                        {fmtRange(r.coreDays, "d")} · {fmtRange(r.mvpDays, "d")} · {fmtRange(r.parityDays, "d")}
                      </td>
                      <td>
                        <span className={`tag ${r.tierMonotonic ? "observed" : "accent"}`}>
                          {r.tierMonotonic ? "core <= mvp <= parity" : "drift"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Provider Cost & Latency Profile */}
          <section id="provider-profile">
            <div className="section-head">
              <div>
                <h2 className="h2">Provider cost &amp; latency profile</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  Measured token budget for a 7-page public crawl (~32k chars / 8,500 input tokens and ~3,200 structured JSON output tokens) using published per-token pricing. Rows tagged <code>reference</code> are calibration profiles; <code>live</code> appears when benchmarked against a configured API key.
                </p>
              </div>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Profile</th>
                    <th>Token budget (7-page crawl)</th>
                    <th>Est. USD / teardown</th>
                    <th>Typical latency</th>
                    <th>Schema pass</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {modelBenchmarks.map((m) => (
                    <tr key={m.modelId}>
                      <td>
                        <strong>{m.label}</strong>
                        <div className="tiny faint mono">{m.modelId}</div>
                      </td>
                      <td>
                        <span className={`tag ${m.source === "live" ? "observed" : "stated"}`}>{m.source}</span>
                      </td>
                      <td className="num small">
                        {m.inputTokensPerTeardown > 0
                          ? `${m.inputTokensPerTeardown.toLocaleString()} in / ${m.outputTokensPerTeardown.toLocaleString()} out`
                          : "0 tokens (local rules)"}
                      </td>
                      <td className="num">
                        <strong>{fmtUsd(m.estimatedCostUsd)}</strong>
                        {m.inputPricePer1MUsd > 0 && (
                          <div className="tiny faint">
                            ${m.inputPricePer1MUsd}/M in · ${m.outputPricePer1MUsd}/M out
                          </div>
                        )}
                      </td>
                      <td className="num">{m.typicalLatencySec.toFixed(1)}s</td>
                      <td className="num">{m.schemaCompliancePct}%</td>
                      <td className="small muted">{m.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4. CLI Reproduction */}
          <section id="reproduce">
            <div className="section-head">
              <div>
                <h2 className="h2">Reproduce locally</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  Run the deterministic harness locally or in CI to regenerate <code>data/evals/latest.json</code> and enforce 100% schema, grounding, and stress-test pass gates.
                </p>
              </div>
            </div>
            <pre className="codeblock">{`# Run the full catalog + adversarial grounding harness (exits 1 on any failure)
pnpm eval

# Or run the CLI runner directly and inspect the JSON API payload
npx tsx scripts/run-eval.ts
curl -s http://localhost:3000/api/v1/evals | jq '{schema: .catalog.schemaPassRate, grounding: .catalog.avgGroundedPct, stress: .groundingStress.passRate}'`}</pre>
          </section>
        </div>
      </div>
    </section>
  );
}
