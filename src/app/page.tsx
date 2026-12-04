import Link from "next/link";
import { db } from "@/lib/db";
import { toIndexRow } from "@/lib/index-row";
import { calibration } from "@/lib/repo";
import type { Teardown } from "@/lib/schema";
import { categorySlug } from "@/lib/site";
import { DirectoryClient, type DirectoryItem } from "@/components/DirectoryClient";
import { Faq, JsonLd, faqJsonLd } from "@/components/ui";

export const dynamic = "force-dynamic";

const EXAMPLE_REPOS = [
  { repo: "calcom/cal.com", href: "/tools/fork-readiness?repo=calcom%2Fcal.com" },
  { repo: "n8n-io/n8n", href: "/tools/fork-readiness?repo=n8n-io%2Fn8n" },
  { repo: "hashicorp/terraform", href: "/tools/fork-readiness?repo=hashicorp%2Fterraform" },
  { repo: "AppFlowy-IO/AppFlowy", href: "/tools/fork-readiness?repo=AppFlowy-IO%2FAppFlowy" },
] as const;

const HOME_FAQ = [
  {
    q: "How does the GitHub fork-readiness audit work?",
    a: "It queries live public GitHub metadata and scores any repository from 0 to 100 across five deterministic axes: commercial license permissiveness, 30-day commit velocity, bus factor, community adoption, and maintenance hygiene. Strong copyleft (AGPL/GPL), source-available/unverified licenses, and archived repositories trigger hard score caps so commercial blockers are never masked by star counts.",
  },
  {
    q: "How are the difficulty scores and timelines calculated?",
    a: "Every SaaS blueprint is rated on 7 independent engineering dimensions (1–5). Overall difficulty is computed deterministically in code as 0.55 × mean + 0.45 × hardest dimension so one extreme bottleneck dominates. Timelines sum concrete component ranges in working days for one developer directing AI coding agents, plus a standard SaaS foundation.",
  },
  {
    q: "Is it legal to fork an open-source repo or rebuild a competing product?",
    a: "Commercial rights when forking depend on the repository's license (MIT/Apache/BSD vs. AGPL/GPL vs. source-available licenses like BSL or ELv2). Studying public behavior, documentation, and published APIs to build an original product from your own code is different from copying source code, assets, or trademarks, or breaking access controls. Laws and terms vary by country—see our legal guide. Nothing here is legal advice.",
  },
];

export default async function HomePage() {
  const [c, cal] = await Promise.all([db(), calibration()]);
  const rows = await c.execute("SELECT data, views FROM teardowns ORDER BY name ASC");
  const items: DirectoryItem[] = rows.rows.map((row) => {
    const t = JSON.parse(String(row.data)) as Teardown;
    return {
      ...toIndexRow(t, Number(row.views)),
      mode: t.mode ?? "curated",
    };
  });

  const curatedCount = items.filter((i) => i.mode === "curated").length;
  const blueprintCount = curatedCount || 20;
  const catalogItems = items.filter((i) => i.mode !== "heuristic");
  const categories = [...new Set((catalogItems.length > 0 ? catalogItems : items).map((i) => i.category))];

  return (
    <>
      <JsonLd data={faqJsonLd(HOME_FAQ)} />

      {/* Quiet, focused editorial masthead leading with the live Fork-Readiness wedge */}
      <section className="section" style={{ paddingBottom: 32 }}>
        <div className="container">
          <div style={{ maxWidth: 700 }}>
            <h1 className="display">Before you fork it, know if you can sell it.</h1>
            <p className="lede" style={{ marginTop: 14 }}>
              Audit any public GitHub repository for commercial license traps, archived upstreams, commit velocity, and bus factor — then watch it for drift. Browse {blueprintCount} curated SaaS build-vs-buy blueprints below.
            </p>
          </div>

          <form action="/tools/fork-readiness" method="get" className="searchbar" style={{ maxWidth: 660, marginTop: 24 }}>
            <input
              type="text"
              name="repo"
              placeholder="Paste any GitHub repo (e.g. calcom/cal.com, n8n-io/n8n, hashicorp/terraform)"
              aria-label="Audit any public GitHub repository for fork-readiness"
            />
            <button type="submit" className="btn accent">
              Audit fork-readiness →
            </button>
          </form>

          <div className="row" style={{ marginTop: 12, gap: 6 }}>
            <span className="tiny faint" style={{ marginRight: 2 }}>Try:</span>
            {EXAMPLE_REPOS.map((ex) => (
              <Link key={ex.repo} href={ex.href} className="chip mono">
                {ex.repo}
              </Link>
            ))}
          </div>

          <div style={{ marginTop: 12 }}>
            <Link href="/watchlist" className="small link">
              Watch repos for license &amp; velocity drift →
            </Link>
          </div>

          <div className="row tiny faint" style={{ marginTop: 18, gap: 12 }}>
            <span>Live GitHub API</span>
            <span>·</span>
            <span>Commercial license &amp; archived gates</span>
            <span>·</span>
            <span><strong className="num">{blueprintCount}</strong> curated SaaS blueprints</span>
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
          <DirectoryClient items={items} hideHeuristicByDefault />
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
            <Link href="/tools/fork-readiness" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">GitHub fork-readiness</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Audit any public GitHub repo (0–100) for commercial license traps, archived status, commit velocity, and bus factor.
              </p>
            </Link>
            <Link href="/tools/estimate" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">Estimate calculator</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Toggle modules, scale team size with Brooks&apos;s Law overhead, model budget, and export <code>AGENTS.md</code>.
              </p>
            </Link>
            <Link href="/evals" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">Eval scorecard</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Automated schema, citation faithfulness, and adversarial hallucination-catch benchmarks across models.
              </p>
            </Link>
            <Link href="/developers" style={{ display: "block", paddingTop: 14, borderTop: "1px solid var(--line-strong)" }}>
              <div className="h3">REST API, CLI &amp; MCP</div>
              <p className="small muted" style={{ marginTop: 6 }}>
                Scaffold clean-room starter repos via CLI or query 7 MCP tools from Claude Code, Cursor, and Antigravity.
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
