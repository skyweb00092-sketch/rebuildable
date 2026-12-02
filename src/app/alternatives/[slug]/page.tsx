import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTeardown } from "@/lib/repo";
import { DIFFICULTY_LABELS, fmtRange, overallScore, tierDays } from "@/lib/scoring";
import { DScore, Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = await getTeardown((await params).slug);
  if (!t) return { title: "Alternatives" };
  return {
    title: `Open-source alternatives to ${t.name}`,
    description: `${t.alternatives.length} open-source alternatives to ${t.name}: licenses, what each project covers, and what is missing.`,
  };
}

export default async function ProductAlternativesPage({ params }: { params: Promise<{ slug: string }> }) {
  const t = await getTeardown((await params).slug);
  if (!t) notFound();
  const score = overallScore(t);

  return (
    <section className="section">
      <div className="container narrow">
        <div className="breadcrumbs" style={{ marginBottom: 12 }}>
          <Link href="/">Directory</Link>
          <span>/</span>
          <Link href="/alternatives">Alternatives</Link>
          <span>/</span>
          <span style={{ color: "var(--ink)" }}>{t.name}</span>
        </div>

        <Kicker accent>Open-source starting points</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Open-source alternatives to {t.name}</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          {t.alternatives.length} projects extracted from our {t.name} teardown. Always verify the upstream license file before adopting or forking.
        </p>

        <div className="stack" style={{ "--gap": "14px", marginBottom: 28 } as React.CSSProperties}>
          {t.alternatives.map((a) => (
            <div key={a.name} className="card">
              <div className="row between" style={{ marginBottom: 8 }}>
                <a href={a.url} target="_blank" rel="noopener noreferrer" className="h3 link">{a.name} ↗</a>
                <div className="row" style={{ gap: 6 }}>
                  <span className="tag">{a.license}</span>
                  {a.selfHostable && <span className="tag observed">Self-hostable</span>}
                </div>
              </div>
              <p className="small" style={{ color: "var(--ink-2)", margin: "0 0 6px" }}><strong style={{ color: "var(--ink)" }}>Covers:</strong> {a.covers}</p>
              <p className="small muted" style={{ margin: 0 }}><strong style={{ color: "var(--ink)" }}>Missing:</strong> {a.missing}</p>
            </div>
          ))}
        </div>

        <div className="card tint row between">
          <div>
            <div className="kicker">Full teardown</div>
            <div style={{ marginTop: 4 }}>
              <strong>{t.name}</strong> is rated <DScore score={score} /> ({DIFFICULTY_LABELS[score]}), MVP ~<strong className="num">{fmtRange(tierDays(t, "mvp"))}</strong>.
            </div>
          </div>
          <Link href={`/${t.slug}`} className="btn accent sm">Open full teardown →</Link>
        </div>
      </div>
    </section>
  );
}
