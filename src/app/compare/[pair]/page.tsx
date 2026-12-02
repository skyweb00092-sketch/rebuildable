import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTeardown, listSummaries } from "@/lib/repo";
import { DIMENSIONS } from "@/lib/schema";
import { DIFFICULTY_LABELS, fmtRange, lockInLabel, lockInScore, overallScore, tierDays } from "@/lib/scoring";
import { ComparePicker } from "@/components/ComparePicker";
import { RadarChart } from "@/components/RadarChart";
import { DScore, Kicker, MonoLogo } from "@/components/ui";

export const dynamic = "force-dynamic";

function parsePair(pair: string): [string, string] | null {
  const parts = pair.split("-vs-");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return [parts[0].toLowerCase(), parts[1].toLowerCase()];
}

export async function generateMetadata({ params }: { params: Promise<{ pair: string }> }): Promise<Metadata> {
  const parsed = parsePair((await params).pair);
  if (!parsed) return { title: "Compare" };
  const [a, b] = await Promise.all([getTeardown(parsed[0]), getTeardown(parsed[1])]);
  if (!a || !b) return { title: "Compare" };
  return {
    title: `${a.name} vs ${b.name}: which is harder to rebuild?`,
    description: `Side-by-side engineering comparison of ${a.name} (${overallScore(a)}/5) vs ${b.name} (${overallScore(b)}/5): 7-dimension radar, MVP timelines, bottlenecks, and lock-in.`,
  };
}

export default async function ComparePairPage({ params }: { params: Promise<{ pair: string }> }) {
  const parsed = parsePair((await params).pair);
  if (!parsed) notFound();
  const [a, b, all] = await Promise.all([getTeardown(parsed[0]), getTeardown(parsed[1]), listSummaries()]);
  if (!a || !b) notFound();

  const scoreA = overallScore(a);
  const scoreB = overallScore(b);
  const lockA = lockInScore(a);
  const lockB = lockInScore(b);

  return (
    <section className="section">
      <div className="container">
        <div className="breadcrumbs" style={{ marginBottom: 12 }}>
          <Link href="/">Directory</Link>
          <span>/</span>
          <Link href="/compare">Compare</Link>
          <span>/</span>
          <span style={{ color: "var(--ink)" }}>{a.name} vs {b.name}</span>
        </div>

        <Kicker accent>Engineering comparison</Kicker>
        <h1 className="h1" style={{ marginTop: 6, marginBottom: 18 }}>
          {a.name} vs {b.name}
        </h1>

        <div style={{ marginBottom: 26 }}>
          <ComparePicker items={all.map((i) => ({ slug: i.slug, name: i.name }))} initialA={a.slug} initialB={b.slug} />
        </div>

        <div className="grid c2" style={{ marginBottom: 28, alignItems: "center" }}>
          <div className="card" style={{ display: "grid", placeItems: "center", padding: 24 }}>
            <RadarChart
              size={340}
              series={[
                { name: a.name, dimensions: a.dimensions, color: "var(--accent)" },
                { name: b.name, dimensions: b.dimensions, color: "var(--teal)" },
              ]}
            />
          </div>

          <div className="stack" style={{ "--gap": "14px" } as React.CSSProperties}>
            {[
              { t: a, score: scoreA, lock: lockA, col: "var(--accent)" },
              { t: b, score: scoreB, lock: lockB, col: "var(--teal)" },
            ].map(({ t, score, lock, col }) => (
              <div key={t.slug} className="card" style={{ borderLeft: `4px solid ${col}` }}>
                <div className="row between">
                  <Link href={`/${t.slug}`} className="row" style={{ gap: 10 }}>
                    <MonoLogo name={t.name} size={36} />
                    <div>
                      <strong style={{ fontSize: "1.06rem", color: "var(--ink)" }}>{t.name}</strong>
                      <div className="tiny muted">{t.category} · {t.domain}</div>
                    </div>
                  </Link>
                  <DScore score={score} size="1.35rem" showLabel />
                </div>
                <div className="grid c3" style={{ marginTop: 14, "--gap": "8px" } as React.CSSProperties}>
                  <div className="small"><span className="tiny muted" style={{ display: "block" }}>Core</span><strong className="num">{fmtRange(tierDays(t, "core"), "d")}</strong></div>
                  <div className="small"><span className="tiny muted" style={{ display: "block" }}>Full MVP</span><strong className="num">{fmtRange(tierDays(t, "mvp"), "d")}</strong></div>
                  <div className="small"><span className="tiny muted" style={{ display: "block" }}>Portability</span><strong className="num">{lock !== null ? `${lock}/10` : "n/a"}</strong></div>
                </div>
                <div className="small muted" style={{ marginTop: 10 }}>
                  <strong style={{ color: "var(--ink)" }}>Verdict:</strong> {t.verdict.headline}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Dimension delta table */}
        <div className="table-wrap" style={{ marginBottom: 28 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Dimension</th>
                <th>{a.name}</th>
                <th>{b.name}</th>
                <th>Delta</th>
              </tr>
            </thead>
            <tbody>
              {DIMENSIONS.map((d) => {
                const va = a.dimensions[d.key];
                const vb = b.dimensions[d.key];
                const delta = va.score - vb.score;
                return (
                  <tr key={d.key}>
                    <td><strong>{d.label}</strong></td>
                    <td>
                      <DScore score={va.score} />
                      <div className="tiny muted" style={{ marginTop: 3 }}>{va.reason}</div>
                    </td>
                    <td>
                      <DScore score={vb.score} />
                      <div className="tiny muted" style={{ marginTop: 3 }}>{vb.reason}</div>
                    </td>
                    <td className="mono small" style={{ whiteSpace: "nowrap" }}>
                      {delta === 0 ? "Tie" : delta > 0 ? `${a.name} +${delta}` : `${b.name} +${Math.abs(delta)}`}
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td><strong>Overall</strong></td>
                <td><DScore score={scoreA} /> <span className="tiny muted">{DIFFICULTY_LABELS[scoreA]}</span></td>
                <td><DScore score={scoreB} /> <span className="tiny muted">{DIFFICULTY_LABELS[scoreB]}</span></td>
                <td className="mono small">{scoreA === scoreB ? "Equal" : scoreA > scoreB ? `${a.name} harder` : `${b.name} harder`}</td>
              </tr>
              <tr>
                <td><strong>Data portability</strong></td>
                <td><strong className="num">{lockA ?? "n/a"}/10</strong> <span className="tiny muted">{lockInLabel(lockA)}</span></td>
                <td><strong className="num">{lockB ?? "n/a"}/10</strong> <span className="tiny muted">{lockInLabel(lockB)}</span></td>
                <td className="mono small">
                  {lockA !== null && lockB !== null ? (lockA === lockB ? "Equal" : lockA > lockB ? `${a.name} more portable` : `${b.name} more portable`) : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="row between">
          <Link href={`/${a.slug}`} className="btn ghost">Read full {a.name} teardown →</Link>
          <Link href={`/${b.slug}`} className="btn ghost">Read full {b.name} teardown →</Link>
        </div>
      </div>
    </section>
  );
}
