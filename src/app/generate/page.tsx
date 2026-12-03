import type { Metadata } from "next";
import { resolveProvider } from "@/lib/engine";
import { LiveGenerator } from "@/components/LiveGenerator";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Generate a live teardown",
  description:
    "Enter any public software URL or product name to fetch public signals, detect its tech stack, and generate a structured engineering teardown with source citations.",
};

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ q?: string; job?: string }> }) {
  const sp = await searchParams;
  const prov = resolveProvider();
  const isHeuristic = prov.provider === "heuristic";

  return (
    <section className="section">
      <div className="container narrow">
        <Kicker accent>Live research engine</Kicker>
        <h1 className="h1" style={{ marginTop: 8 }}>Generate a teardown for any app</h1>
        <p className="lede" style={{ marginTop: 10, marginBottom: 22 }}>
          We check <code>robots.txt</code>, fetch public pages (homepage, pricing, docs, API, security), inspect HTTP headers and DNS, and compute difficulty &amp; portability scores deterministically.{" "}
          {isHeuristic
            ? "Because no LLM API key is configured on this instance, teardowns run in heuristic mode using observed headers, DNS, and public page signals only."
            : `Synthesizing architecture analysis and source-cited quotes via ${prov.provider} (${prov.modelId}), then verifying every stated quote against the fetched text.`}
        </p>

        {isHeuristic && (
          <div
            className="card tint"
            style={{ marginBottom: 22, borderLeft: "3px solid var(--accent)" }}
            role="status"
          >
            <div className="kicker">Heuristic / offline synthesis mode active</div>
            <p className="small muted" style={{ margin: "6px 0 0" }}>
              Live HTTP headers, DNS records, tech signatures, and public subpages are still fetched directly from the target domain, but deep architectural synthesis and verbatim LLM quote extraction are disabled until a{" "}
              <code>GOOGLE_GENERATIVE_AI_API_KEY</code>, <code>ANTHROPIC_API_KEY</code>, <code>OPENAI_API_KEY</code>, or{" "}
              <code>OPENROUTER_API_KEY</code> is configured. Unquoted heuristic inferences are automatically labelled <code>inferred</code>.
            </p>
          </div>
        )}

        <LiveGenerator initialQuery={sp.q || ""} initialJob={sp.job || ""} provider={prov.provider} />

        <div className="grid c3" style={{ marginTop: 32 }}>
          <div className="card tint">
            <div className="kicker">Polite &amp; public-only</div>
            <p className="small muted" style={{ margin: "6px 0 0" }}>
              Honours <code>robots.txt</code>, blocks private networks, never logs in, and never attempts to bypass access controls.
            </p>
          </div>
          <div className="card tint">
            <div className="kicker">Citation verifier</div>
            <p className="small muted" style={{ margin: "6px 0 0" }}>
              In LLM mode, every <code>stated</code> fact requires a real source and verbatim quote passing overlap, numeric/price, and negation polarity checks; <code>observed</code> header/DNS signals match live responses, and unverified claims drop to <code>inferred</code>.
            </p>
          </div>
          <div className="card tint">
            <div className="kicker">Versioned diffs</div>
            <p className="small muted" style={{ margin: "6px 0 0" }}>
              Re-running an existing product saves a new version and automatically computes what changed since last time.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
