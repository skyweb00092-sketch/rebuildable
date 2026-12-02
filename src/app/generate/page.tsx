import type { Metadata } from "next";
import { resolveProvider } from "@/lib/engine";
import { LiveGenerator } from "@/components/LiveGenerator";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Generate a live teardown",
  description: "Enter any public software URL or product name to fetch public signals, detect its tech stack, and generate a cited engineering teardown in real time.",
};

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ q?: string; job?: string }> }) {
  const sp = await searchParams;
  const prov = resolveProvider();

  return (
    <section className="section">
      <div className="container narrow">
        <Kicker accent>Live research engine</Kicker>
        <h1 className="h1" style={{ marginTop: 8 }}>Generate a teardown for any app</h1>
        <p className="lede" style={{ marginTop: 10, marginBottom: 26 }}>
          We check <code>robots.txt</code>, fetch public pages (homepage, pricing, docs, API, security), inspect HTTP headers and DNS, synthesize a structured teardown with cited quotes, and score it deterministically.
        </p>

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
              Every <code>observed</code> or <code>stated</code> fact is checked against fetched source text; unverified claims drop to <code>inferred</code>.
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
