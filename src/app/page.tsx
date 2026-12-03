import Link from "next/link";
import { calibration, listIndexRows } from "@/lib/repo";
import { categorySlug } from "@/lib/site";
import { DirectoryClient } from "@/components/DirectoryClient";
import { Faq, JsonLd, faqJsonLd } from "@/components/ui";

export const dynamic = "force-dynamic";

const HOME_FAQ = [
  {
    q: "How are the difficulty scores and timelines calculated?",
    a: "Every product is rated on 7 independent engineering dimensions (1–5). Overall difficulty is computed deterministically in code as 0.55 × mean + 0.45 × hardest dimension so one extreme bottleneck dominates. Timelines sum concrete component ranges in working days for one developer directing AI coding agents, plus a standard SaaS foundation.",
  },
  {
    q: "How do you prevent hallucinated claims?",
    a: "Our live engine fetches public pages (respecting robots.txt), HTTP headers, and DNS records. Every fact tagged observed or stated must cite a fetched source and quote text from it; claims that fail quote verification are automatically downgraded to inferred.",
  },
  {
    q: "Is it legal to reverse engineer or rebuild a competing product?",
    a: "Studying public behavior, documentation, and published APIs to build an original product from your own code is different from copying source code, assets, or trademarks, or breaking access controls. Laws and terms of service vary by country—see our legal guide. Nothing here is legal advice.",
  },
];

export default async function HomePage() {
  const [items, cal] = await Promise.all([listIndexRows(), calibration()]);
  const categories = [...new Set(items.map((i) => i.category))];

  return (
    <>
      <JsonLd data={faqJsonLd(HOME_FAQ)} />

      {/* Quiet, focused editorial masthead */}
      <section className="section" style={{ paddingBottom: 32 }}>
        <div className="container">
          <div style={{ maxWidth: 680 }}>
            <h1 className="display">How hard is it to rebuild any app?</h1>
            <p className="lede" style={{ marginTop: 14 }}>
              Evidence-cited engineering teardowns of popular software: 7-axis complexity profiles, MVP timelines for one developer directing AI coding agents, open-source starting points, and live analysis for any public URL.
            </p>
          </div>

          <form action="/generate" method="get" className="searchbar" style={{ maxWidth: 600, marginTop: 24 }}>
            <input
              type="text"
              name="q"
              placeholder="Analyze any product URL live (e.g. cal.com, resend.com, raycast.com)"
              aria-label="Generate a live teardown for any URL"
            />
            <button type="submit" className="btn accent">
              Analyze live →
            </button>
          </form>

          <div className="row tiny faint" style={{ marginTop: 14, gap: 16 }}>
            <span><strong className="num">{items.length}</strong> teardowns indexed</span>
            <span>·</span>
            <span><strong className="num">7</strong> deterministic axes</span>
            <span>·</span>
            <span>Public signals only</span>
            {cal.n > 0 && (
              <>
                <span>·</span>
                <Link href="/build-logs" className="link">Calibrated by {cal.n} build log{cal.n > 1 ? "s" : ""} ({cal.ratio}×)</Link>
              </>
            )}
          </div>
        </div>
      </section>

      <hr className="rule" />

      {/* Core utility: scannable specification index */}
      <section className="section" id="directory">
        <div className="container">
          <div className="section-head">
            <h2 className="h2">Software blueprints</h2>
            <span className="tiny faint">Select any two rows to compare side by side</span>
          </div>
          <DirectoryClient items={items} />
        </div>
      </section>

      <hr className="rule" />

      {/* Restrained hairline tools strip (no icon-stuffed bento boxes) */}
      <section className="section">
        <div className="container">
          <div className="section-head">
            <h2 className="h2">Tools &amp; interfaces</h2>
            <Link href="/methodology" className="small link">Read methodology →</Link>
          </div>
          <div className="grid c4" style={{ "--gap": "24px" } as React.CSSProperties}>
            <Link href="/tools/estimate" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">Estimate calculator</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Toggle modules, scale team size with Brooks&apos;s Law overhead, model budget, and download <code>AGENTS.md</code>.
              </p>
            </Link>
            <Link href="/tools/stack-checker" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">Stack checker</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Inspect any site&apos;s public headers, scripts, cookies, DNS MX/TXT/NS, and security header grade.
              </p>
            </Link>
            <Link href="/lock-in" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">Lock-in &amp; export</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Compare data portability (0–10) across export formats, public APIs, and plan gating.
              </p>
            </Link>
            <Link href="/developers" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">REST API &amp; MCP</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Query teardowns, compare products, or pull starter specs directly inside Claude Code, Cursor, or Antigravity.
              </p>
            </Link>
          </div>
        </div>
      </section>

      <hr className="rule" />

      {/* FAQ + Category links */}
      <section className="section">
        <div className="container narrow">
          <h2 className="h2" style={{ marginBottom: 16 }}>Questions</h2>
          <Faq items={HOME_FAQ} />

          <div style={{ marginTop: 32 }}>
            <div className="tiny faint" style={{ marginBottom: 10 }}>Categories</div>
            <div className="row" style={{ gap: 6 }}>
              {categories.map((c) => (
                <Link key={c} href={`/category/${categorySlug(c)}`} className="chip">
                  {c}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
