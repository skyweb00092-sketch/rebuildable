import Link from "next/link";
import { calibration, listSummaries } from "@/lib/repo";
import { fmtRange } from "@/lib/scoring";
import { categorySlug } from "@/lib/site";
import { DirectoryClient } from "@/components/DirectoryClient";
import { DBar, DScore, Faq, JsonLd, Kicker, MonoLogo, faqJsonLd } from "@/components/ui";

export const dynamic = "force-dynamic";

const HOME_FAQ = [
  {
    q: "How are the difficulty scores and timelines calculated?",
    a: "Every product is rated on 7 independent engineering dimensions (1–5). The overall difficulty score is computed deterministically in code as 0.55 × mean + 0.45 × hardest dimension so one extreme bottleneck always dominates. Timelines sum concrete component ranges in working days for one developer directing AI coding agents, plus a standard SaaS foundation.",
  },
  {
    q: "How does Rebuildable prevent hallucinated claims?",
    a: "Our live engine fetches public pages (respecting robots.txt), HTTP headers, and DNS records. Every fact tagged 'observed' or 'stated' must cite a fetched source and quote text from it; claims that fail quote verification are automatically downgraded to 'inferred'.",
  },
  {
    q: "Is it legal to reverse engineer or rebuild a competing product?",
    a: "Studying public behavior, documentation, and published APIs to build an original product from your own code is fundamentally different from copying source code, assets, or trademarks, or breaking access controls. Laws and terms of service vary by country—read our plain-English legal guide. Nothing on this site is legal advice.",
  },
  {
    q: "What makes this different from static teardown blogs?",
    a: "You can generate a new teardown for any public URL live, customize the estimate for your team size, AI workflow and scope, compare any two products on a radar chart, track version diffs over time, query teardowns over REST or MCP, and compare estimates against real community build logs.",
  },
];

export default async function HomePage() {
  const [items, cal] = await Promise.all([listSummaries(), calibration()]);
  const leaderboard = [...items].sort((a, b) => b.score - a.score || b.mvpDays[1] - a.mvpDays[1]).slice(0, 8);
  const categories = [...new Set(items.map((i) => i.category))];

  return (
    <>
      <JsonLd data={faqJsonLd(HOME_FAQ)} />

      {/* Hero */}
      <section className="section" style={{ paddingBottom: 36 }}>
        <div className="container">
          <div style={{ maxWidth: 820 }}>
            <Kicker accent>Evidence-cited software blueprints</Kicker>
            <h1 className="display" style={{ marginTop: 12 }}>
              How hard is it to <em>rebuild</em> any app?
            </h1>
            <p className="lede" style={{ marginTop: 18 }}>
              Sourced engineering teardowns of popular software: 7-axis complexity scores, interactive MVP timelines for developers directing AI coding agents, the actual bottlenecks, open-source starting points, and live generation for any URL.
            </p>
          </div>

          {/* Primary action: jump straight into live generation */}
          <form action="/generate" method="get" className="searchbar" style={{ maxWidth: 680, marginTop: 26 }}>
            <input
              type="text"
              name="q"
              placeholder="Paste any product URL or name to generate a live teardown (e.g. cal.com, resend.com)…"
              aria-label="Generate a teardown for any URL or product"
            />
            <button type="submit" className="btn accent">
              Analyze live <span className="arrow">→</span>
            </button>
          </form>

          {/* Grounded metrics bar — always real server data, never "0 products" */}
          <div className="row" style={{ marginTop: 22, gap: 22 }}>
            <div className="small muted">
              <strong className="num" style={{ color: "var(--ink)" }}>{items.length}</strong> teardowns indexed
            </div>
            <div className="small muted">
              <strong className="num" style={{ color: "var(--ink)" }}>7</strong> deterministic dimensions
            </div>
            <div className="small muted">
              <strong className="num" style={{ color: "var(--ink)" }}>{categories.length}</strong> categories
            </div>
            {cal.n > 0 ? (
              <Link href="/build-logs" className="small link">
                Calibrated by {cal.n} build log{cal.n > 1 ? "s" : ""} ({cal.ratio}×)
              </Link>
            ) : (
              <Link href="/build-logs" className="small link">
                Log your build to calibrate estimates →
              </Link>
            )}
          </div>
        </div>
      </section>

      <hr className="rule" />

      {/* Directory */}
      <section className="section" id="directory">
        <div className="container">
          <div className="section-head">
            <div>
              <Kicker>Directory</Kicker>
              <h2 className="h2">Explore software blueprints</h2>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <Link href="/compare" className="btn ghost sm">Compare two apps</Link>
              <Link href="/tools/stack-checker" className="btn ghost sm">Check any site&apos;s stack</Link>
            </div>
          </div>

          <DirectoryClient items={items} />
        </div>
      </section>

      <hr className="rule" />

      {/* Difficulty leaderboard + Quick tools */}
      <section className="section">
        <div className="container">
          <div className="grid c2" style={{ "--gap": "28px", alignItems: "start" } as React.CSSProperties}>
            <div>
              <div className="section-head">
                <div>
                  <Kicker>Difficulty leaderboard</Kicker>
                  <h2 className="h2">Hardest systems to recreate</h2>
                </div>
                <Link href="/teardowns?sort=hardest" className="small link">Full ranking →</Link>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Product</th>
                      <th>MVP</th>
                      <th>Difficulty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((item, idx) => (
                      <tr key={item.slug}>
                        <td className="num muted">{idx + 1}</td>
                        <td>
                          <Link href={`/${item.slug}`} className="row" style={{ gap: 9 }}>
                            <MonoLogo name={item.name} size={26} />
                            <span>
                              <strong>{item.name}</strong>
                              <span className="tiny muted" style={{ display: "block" }}>{item.category}</span>
                            </span>
                          </Link>
                        </td>
                        <td className="num small">{fmtRange(item.mvpDays, "d")}</td>
                        <td>
                          <div className="row" style={{ gap: 8 }}>
                            <DScore score={item.score} />
                            <DBar score={item.score} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="stack" style={{ "--gap": "14px" } as React.CSSProperties}>
              <div className="section-head" style={{ marginBottom: 4 }}>
                <div>
                  <Kicker>Toolkit</Kicker>
                  <h2 className="h2">Go deeper before you code</h2>
                </div>
              </div>
              <Link href="/tools/estimate" className="card card-link">
                <div className="kicker accent">01 · Calculator</div>
                <h3 className="h3" style={{ marginTop: 4 }}>Interactive estimate &amp; budget calculator</h3>
                <p className="small muted" style={{ margin: "6px 0 0" }}>
                  Toggle individual modules, scale team size with Brooks&apos;s Law overhead, set your day rate, and export a tailored <code>AGENTS.md</code>.
                </p>
              </Link>
              <Link href="/compare" className="card card-link">
                <div className="kicker accent">02 · Compare</div>
                <h3 className="h3" style={{ marginTop: 4 }}>Side-by-side radar comparison</h3>
                <p className="small muted" style={{ margin: "6px 0 0" }}>
                  Overlay any two products across all 7 engineering dimensions, timelines, hard bottlenecks, and data portability.
                </p>
              </Link>
              <Link href="/tools/stack-checker" className="card card-link">
                <div className="kicker accent">03 · Stack checker v2</div>
                <h3 className="h3" style={{ marginTop: 4 }}>Inspect any website&apos;s stack &amp; security grade</h3>
                <p className="small muted" style={{ margin: "6px 0 0" }}>
                  Reads public headers, scripts, cookies, DNS MX/TXT/NS and <code>security.txt</code> while respecting <code>robots.txt</code>.
                </p>
              </Link>
              <Link href="/developers" className="card card-link">
                <div className="kicker accent">04 · API &amp; MCP</div>
                <h3 className="h3" style={{ marginTop: 4 }}>Query teardowns from Claude Code, Cursor &amp; agents</h3>
                <p className="small muted" style={{ margin: "6px 0 0" }}>
                  Open REST endpoints plus a native JSON-RPC 2.0 MCP server at <code>/api/mcp</code>.
                </p>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <hr className="rule" />

      {/* Methodology */}
      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <Kicker>Methodology</Kicker>
              <h2 className="h2">Public signals, deterministic math, zero black boxes</h2>
            </div>
            <Link href="/methodology" className="small link">Read full rubric →</Link>
          </div>
          <div className="grid c3">
            <div className="card">
              <div className="kicker accent">01 · Ground</div>
              <h3 className="h3" style={{ marginTop: 6 }}>Cited facts only</h3>
              <p className="small muted" style={{ margin: "8px 0 0" }}>
                Every teardown separates what we <strong>observed</strong> (headers, scripts, DNS), what public pages <strong>stated</strong>, and what is <strong>inferred</strong>. Unverified quotes are automatically downgraded.
              </p>
            </div>
            <div className="card">
              <div className="kicker accent">02 · Score</div>
              <h3 className="h3" style={{ marginTop: 6 }}>Deterministic rubric</h3>
              <p className="small muted" style={{ margin: "8px 0 0" }}>
                Overall difficulty, MVP timelines, and portability scores are computed in code from structured inputs—not invented on the fly—so products stay comparable.
              </p>
            </div>
            <div className="card">
              <div className="kicker accent">03 · Calibrate</div>
              <h3 className="h3" style={{ marginTop: 6 }}>Reality-checked by builders</h3>
              <p className="small muted" style={{ margin: "8px 0 0" }}>
                Builders log actual days shipped vs. our estimate. That median calibration ratio feeds directly into the interactive calculator.
              </p>
            </div>
          </div>
        </div>
      </section>

      <hr className="rule" />

      {/* Categories & FAQ */}
      <section className="section">
        <div className="container narrow">
          <Kicker>Questions</Kicker>
          <h2 className="h2" style={{ marginTop: 4, marginBottom: 16 }}>Frequently asked</h2>
          <Faq items={HOME_FAQ} />

          <div style={{ marginTop: 40 }}>
            <Kicker>Browse by category</Kicker>
            <div className="row" style={{ gap: 8, marginTop: 12 }}>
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
