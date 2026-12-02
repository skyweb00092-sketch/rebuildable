import type { Metadata } from "next";
import { DIMENSIONS } from "@/lib/schema";
import { Kicker } from "@/components/ui";

export const metadata: Metadata = {
  title: "Methodology & deterministic rubric",
  description: "How Rebuildable gathers public evidence, verifies citations, computes 1–5 difficulty scores, estimates timelines, and calibrates against community build logs.",
};

export default function MethodologyPage() {
  return (
    <section className="section">
      <div className="container narrow prose">
        <Kicker accent>Methodology</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>How every teardown is researched &amp; scored</h1>
        <p className="lede" style={{ marginTop: 10 }}>
          LLM prose without guardrails drifts and invents facts. Rebuildable separates evidence collection, structured synthesis, citation verification, and scoring math into distinct stages.
        </p>

        <h2>1. Seven engineering dimensions</h2>
        <p>Every product is scored 1–5 across seven independent axes:</p>
        <ul>
          {DIMENSIONS.map((d) => (
            <li key={d.key}><strong>{d.label}:</strong> {d.hint}</li>
          ))}
        </ul>

        <h2>2. Deterministic difficulty formula</h2>
        <p>
          The headline 1–5 score is computed in code, never chosen freely by an LLM:
        </p>
        <pre className="codeblock">overall = round(0.55 × mean(7 dimensions) + 0.45 × max(7 dimensions))</pre>
        <p style={{ marginTop: 12 }}>
          Why weight the maximum at 45%? Because software complexity is non-additive: a single 5/5 bottleneck (like Figma&apos;s multiplayer WebGL canvas or Stripe&apos;s financial rails) dominates the build even if marketing pages and billing forms are 2/5.
        </p>

        <h2>3. Citation grounding verifier</h2>
        <p>
          Every fact carries one of three evidence labels: <code>observed</code> (measured directly from HTTP headers, scripts, HTML markers, or DNS), <code>stated</code> (explicitly published on a fetched public page), or <code>inferred</code> (engineering reasoning from category norms). Before a live teardown is saved, our verifier checks every <code>observed</code> and <code>stated</code> fact against the fetched source text; if token overlap fails, the fact is automatically downgraded to <code>inferred</code>.
        </p>

        <h2>4. Timelines &amp; Brooks&apos;s Law scaling</h2>
        <p>
          Base estimates are working days for <strong>1 experienced developer directing AI coding agents</strong> (Claude Code, Cursor, Antigravity), broken down into toggleable <code>core</code>, <code>mvp</code>, and <code>parity</code> modules plus a standard SaaS foundation. When you increase team size in the calculator, calendar time scales as <code>team^0.74</code> rather than linearly to reflect real coordination overhead.
        </p>

        <h2>5. Portability (lock-in) score</h2>
        <p>
          Scored 0–10 from structured signals: data export (4 pts), documented public API (3 pts), open formats like CSV/JSON/Markdown (2 pts), and not plan-gated (1 pt). Products with two or more <code>unknown</code> signals show “Not enough evidence” instead of a misleading 0.
        </p>
      </div>
    </section>
  );
}
