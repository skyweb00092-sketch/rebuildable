import type { Metadata } from "next";
import Link from "next/link";
import { recentChanges } from "@/lib/repo";
import { fmtDate } from "@/lib/site";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Teardown changelog & version diffs",
  description: "Every teardown publication and re-research diff recorded across Rebuildable.",
};

export default async function ChangesPage() {
  const items = await recentChanges(undefined, 50);

  return (
    <section className="section">
      <div className="container narrow">
        <Kicker accent>Version history</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Teardown changelog</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          Every time a teardown is generated or re-researched, we snapshot the record and compute a structured diff across difficulty, timelines, stack, alternatives, and portability.
        </p>

        <div className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
          {items.map((entry, idx) => (
            <div key={`${entry.slug}-${entry.version}-${idx}`} className="card">
              <div className="row between">
                <div className="row" style={{ gap: 8 }}>
                  <Link href={`/${entry.slug}`} className="link"><strong>{entry.name}</strong></Link>
                  <span className="tag">v{entry.version}</span>
                </div>
                <span className="tiny mono muted">{fmtDate(entry.createdAt)}</span>
              </div>
              <div className="small muted" style={{ marginTop: 4 }}>{entry.reason || "Teardown updated"}</div>
              {entry.changes.length > 0 && (
                <ul className="small" style={{ margin: "8px 0 0 18px", padding: 0, color: "var(--ink-2)" }}>
                  {entry.changes.map((c, i) => <li key={i}>{c.text}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
