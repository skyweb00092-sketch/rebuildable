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
    "Public automated evaluation scorecard for Rebuildable: schema compliance, observed & stated verbatim quote coverage vs. inferred facts, 18 unified grounding verifier stress tests, deterministic scoring stability, and published per-token pricing estimates.",
};

const ACTION_LABEL: Record<GroundingAction, string> = {
  keep: "keep grounded",
  downgrade: "downgrade -> inferred",
  strip_ref: "strip dangling ref",
  passthrough: "inferred passthrough",
  fallback_keep: "header/DNS fallback",
};

function fmtUsd(n: number): string {
  if (n === 0) return "$0.000";
  return `$${n.toFixed(4)}`;
}

export default function EvalsPage() {
  const report = loadLatestEvalReport();
  const { catalog, groundingStress, modelPricingEstimates } = report;

  return (
    <section className="section">
      <div className="container">
        <header style={{ marginBottom: 28 }}>
          <h1 className="h1">Evaluation scorecard</h1>
          <p className="lede" style={{ marginTop: 10 }}>
            Automated verification of schema integrity, observed &amp; stated verbatim quote coverage versus inferred facts, unified grounding verifier defenses, and deterministic scoring across the Rebuildable catalog.
          </p>
          <div className="row tiny faint" style={{ marginTop: 12, gap: 12 }}>
            <span className="num">Snapshot {fmtDate(report.generatedAt)}</span>
            <span>·</span>
            <span className="num">{catalog.totalTeardowns} golden teardowns</span>
            <span>·</span>
            <span className="num">{groundingStress.total} verifier tests</span>
            <span>·</span>
            <Link href="/api/v1/evals" className="link mono">
              GET /api/v1/evals
            </Link>
          </div>
        </header>

        {/* Hairline 5-column stat strip — separates observed/stated quote coverage from inferred facts honestly */}
        <div
          className="stat-strip"
          style={{
            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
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
            <div className="tiny faint">Observed &amp; stated quoted</div>
            <div className="num" style={{ fontSize: "1.75rem", fontWeight: 500, marginTop: 4 }}>
              {catalog.nonInferredQuoteBackedPct}%
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              <span className="num">{catalog.quoteBackedFacts}/{catalog.nonInferredFacts}</span> quote-backed ·{" "}
              <span className="num">{catalog.unquotedNonInferredFacts}</span> unquoted
            </div>
          </div>

          <div className="stat-cell">
            <div className="tiny faint">Catalog facts</div>
            <div className="num" style={{ fontSize: "1.75rem", fontWeight: 500, marginTop: 4 }}>
              {catalog.totalFacts}
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              <span className="num">{catalog.quoteBackedFacts}</span> quoted ·{" "}
              <span className="num">{catalog.inferredFacts}</span> inferred ·{" "}
              <span className="num">{catalog.totalDanglingRefs}</span> dangling
            </div>
          </div>

          <div className="stat-cell">
            <div className="tiny faint">Adversarial catch rate</div>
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
              3× repeat run · <span className="num">{catalog.tierMonotonicRate}%</span> monotonic
            </div>
          </div>
        </div>

        <div className="stack" style={{ "--gap": "48px" } as React.CSSProperties}>
          {/* 1. Unified Production Grounding Verifier Stress Tests */}
          <section id="grounding-stress">
            <div className="section-head">
              <div>
                <h2 className="h2">Unified grounding verifier stress tests</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  Runs directly against <code>verifyGrounding()</code> in <code>src/lib/grounding.ts</code>: checks single-span continuity (≥60% meaningful overlap in one clause or ≤240-char window to block scattered-word stitching), claim-to-quote entailment (plan/tier swaps, billing cadence swaps, numeric fidelity, negation &amp; restriction polarity, ≥30% claim-quote overlap), short-quote &amp; unquoted <code>stated</code> rejections, and dangling reference stripping.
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
                            Meaningful token overlap: {(c.overlapRatio * 100).toFixed(0)}%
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
                  . Across <span className="num">{catalog.totalFacts}</span> catalog facts,{" "}
                  <span className="num">
                    {catalog.quoteBackedFacts}/{catalog.nonInferredFacts} ({catalog.nonInferredQuoteBackedPct}%)
                  </span>{" "}
                  of <code>observed</code> and <code>stated</code> facts carry verbatim quotes, while{" "}
                  <span className="num">{catalog.inferredFacts}</span> unquoted architectural notes are explicitly labelled{" "}
                  <code>inferred</code> (<span className="num">{catalog.unquotedNonInferredFacts}</span> unquoted non-inferred facts).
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
                    <th>Observed &amp; stated quoted</th>
                    <th>Inferred</th>
                    <th>Total facts</th>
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
                        <strong>{r.nonInferredQuoteBackedPct}%</strong>
                        <span className="tiny faint" style={{ display: "block" }}>
                          {r.quoteBackedFacts}/{r.nonInferredFacts} quoted
                        </span>
                        {r.danglingRefCount > 0 && (
                          <span className="tiny" style={{ color: "var(--accent)", display: "block" }}>
                            {r.danglingRefCount} dangling
                          </span>
                        )}
                      </td>
                      <td className="num">{r.inferredFacts}</td>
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

          {/* 3. Published Per-Token Pricing Estimates (Unmeasured Offline) */}
          <section id="provider-pricing">
            <div className="section-head">
              <div>
                <h2 className="h2">Published per-token pricing estimates</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  Cost math only for an assumed 7-page public crawl (~32k chars ≈ 8,500 input tokens and ~3,200 structured JSON output tokens) using published vendor token rates. Latency and live LLM schema pass rates are intentionally omitted here until measured live with a configured provider API key.
                </p>
              </div>
              <span className="tag inferred">Unmeasured · pricing estimate only</span>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Measurement status</th>
                    <th>Assumed token budget</th>
                    <th>Est. USD / teardown</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {modelPricingEstimates.map((m) => (
                    <tr key={m.modelId}>
                      <td>
                        <strong>{m.label}</strong>
                        <div className="tiny faint mono">{m.modelId}</div>
                      </td>
                      <td>
                        <span className="tag inferred">{m.statusLabel}</span>
                      </td>
                      <td className="num small">
                        {m.assumedInputTokens > 0
                          ? `${m.assumedInputTokens.toLocaleString()} in / ${m.assumedOutputTokens.toLocaleString()} out`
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
                  Run the deterministic harness locally or in CI to regenerate <code>data/evals/latest.json</code> and enforce 100% schema validity, 0 unquoted non-inferred facts, 0 dangling references, 100% tier monotonicity, and 100% grounding verifier test pass gates.
                </p>
              </div>
            </div>
            <pre className="codeblock">{`# Run the full catalog + unified grounding verifier harness (exits 1 on any failure)
pnpm eval

# Or run the CLI runner directly and inspect the JSON API payload
npx tsx scripts/run-eval.ts
curl -s http://localhost:3000/api/v1/evals | jq '{schema: .catalog.schemaPassRate, nonInferredQuotedPct: .catalog.nonInferredQuoteBackedPct, quoteBacked: .catalog.quoteBackedFacts, inferred: .catalog.inferredFacts, stress: .groundingStress.passRate}'`}</pre>
          </section>
        </div>
      </div>
    </section>
  );
}
