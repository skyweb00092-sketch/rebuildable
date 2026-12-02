import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { calibration, getTeardown, incrementViews, listBuildLogs, listSummaries, listVersions } from "@/lib/repo";
import { DIMENSIONS } from "@/lib/schema";
import {
  DIFFICULTY_LABELS,
  fmtRange,
  groundingRatio,
  lockInBreakdown,
  lockInLabel,
  lockInScore,
  overallScore,
  scoreExplanation,
  tierDays,
} from "@/lib/scoring";
import { APPROACH_LABEL, SITE, categorySlug, fmtDate } from "@/lib/site";
import { buildAgentsMd, buildKickoffPrompt } from "@/lib/kickoff";
import { ArchitectureGraph } from "@/components/ArchitectureGraph";
import { EstimateCalculator } from "@/components/EstimateCalculator";
import { RadarChart } from "@/components/RadarChart";
import { CopyButton, KickoffBox, RefreshButton, WatchButton } from "@/components/TeardownActions";
import { BuildLogForm } from "@/components/BuildLogForm";
import { ConfidenceTag, DBar, DScore, EvidenceTag, JsonLd, Kicker, MonoLogo } from "@/components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTeardown(slug);
  if (!t) return { title: "Not found" };
  const score = overallScore(t);
  return {
    title: `Can you rebuild ${t.name}? Difficulty ${score}/5 (${DIFFICULTY_LABELS[score]})`,
    description: `${t.name} teardown: ${score}/5 rebuild difficulty, ${fmtRange(tierDays(t, "mvp"))} MVP with AI coding agents, architecture blueprint, hard bottlenecks, and open-source alternatives.`,
    alternates: { canonical: `/${t.slug}` },
  };
}

export default async function TeardownPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTeardown(slug);
  if (!t) notFound();

  incrementViews(slug).catch(() => {});

  const [versions, logs, cal, allSummaries] = await Promise.all([
    listVersions(slug),
    listBuildLogs(slug),
    calibration(slug),
    listSummaries(),
  ]);

  const score = overallScore(t);
  const coreDays = tierDays(t, "core");
  const mvpDays = tierDays(t, "mvp");
  const parityDays = tierDays(t, "parity");
  const lock = lockInScore(t);
  const lockRows = lockInBreakdown(t);
  const groundedPct = Math.round(groundingRatio(t) * 100);
  const prompt = buildKickoffPrompt(t);
  const agentsMd = buildAgentsMd(t);
  const badgeUrl = `${SITE.url}/badge/${t.slug}.svg`;
  const badgeMd = `[![${t.name} rebuild difficulty on ${SITE.name}](${badgeUrl})](${SITE.url}/${t.slug})`;

  const peers = allSummaries.filter((s) => s.slug !== t.slug).sort((a, b) => (a.category === t.category ? -1 : 1) - (b.category === t.category ? -1 : 1)).slice(0, 4);
  const factById = new Map(t.facts.map((f) => [f.id, f]));
  const sourceById = new Map(t.sources.map((s) => [s.id, s]));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: `Can you rebuild ${t.name}? Engineering teardown & MVP estimate`,
    description: t.tagline,
    dateModified: t.researchedAt,
    about: { "@type": "SoftwareApplication", name: t.name, url: t.url, applicationCategory: t.category },
  };

  return (
    <>
      <JsonLd data={jsonLd} />

      <article className="section tight">
        <div className="container">
          {/* Breadcrumbs + Actions */}
          <div className="row between" style={{ marginBottom: 20 }}>
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <Link href="/">Directory</Link>
              <span>/</span>
              <Link href={`/category/${categorySlug(t.category)}`}>{t.category}</Link>
              <span>/</span>
              <span style={{ color: "var(--ink)" }}>{t.name}</span>
            </nav>
            <div className="row" style={{ gap: 8 }}>
              <WatchButton slug={t.slug} />
              <RefreshButton domain={t.domain} />
              {peers[0] && (
                <Link href={`/compare/${t.slug}-vs-${peers[0].slug}`} className="btn ghost sm">
                  Compare vs {peers[0].name}
                </Link>
              )}
            </div>
          </div>

          {/* Hero header */}
          <div className="card raised" style={{ padding: 28, marginBottom: 28 }}>
            <div className="row between" style={{ alignItems: "flex-start", gap: 20 }}>
              <div className="row" style={{ gap: 16, alignItems: "flex-start", flex: "1 1 420px" }}>
                <MonoLogo name={t.name} size={56} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row" style={{ gap: 8, marginBottom: 6 }}>
                    <Kicker accent>Product teardown · v{t.version}</Kicker>
                    <ConfidenceTag level={t.confidence} />
                    <span className="tag">{t.mode}</span>
                  </div>
                  <h1 className="h1">{t.name}</h1>
                  <div className="row small muted" style={{ gap: 10, marginTop: 4 }}>
                    <a href={t.url} target="_blank" rel="noopener noreferrer" className="link mono">{t.domain} ↗</a>
                    <span>·</span>
                    <span>{t.sources.length} public sources</span>
                    <span>·</span>
                    <span>{groundedPct}% grounded facts</span>
                    <span>·</span>
                    <span>Researched {fmtDate(t.researchedAt)}</span>
                  </div>
                  <p className="lede" style={{ marginTop: 12, marginBottom: 0, fontSize: "1.02rem" }}>{t.tagline}</p>
                </div>
              </div>

              <div className="card tint" style={{ padding: 18, minWidth: 230 }}>
                <div className="kicker">Rebuild difficulty</div>
                <div style={{ marginTop: 6 }}><DScore score={score} size="2.1rem" showLabel /></div>
                <div style={{ marginTop: 6 }}><DBar score={score} /></div>
                <div className="tiny muted" style={{ marginTop: 10 }}>
                  Core: <strong className="num" style={{ color: "var(--ink)" }}>{fmtRange(coreDays)}</strong>
                  <br />
                  Full MVP: <strong className="num" style={{ color: "var(--ink)" }}>{fmtRange(mvpDays)}</strong>
                  <br />
                  Near-parity: <strong className="num" style={{ color: "var(--ink)" }}>{fmtRange(parityDays)}</strong>
                </div>
              </div>
            </div>

            {/* Featured-snippet summary + Verdict */}
            <div style={{ marginTop: 22, paddingTop: 20, borderTop: "1px solid var(--rule)" }} className="grid c2">
              <div>
                <div className="kicker accent">Verdict · {APPROACH_LABEL[t.verdict.approach]}</div>
                <h2 className="h2" style={{ marginTop: 4 }}>{t.verdict.headline}</h2>
                <p className="small" style={{ color: "var(--ink-2)", marginTop: 8 }}>{t.verdict.rationale}</p>
              </div>
              <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
                <div className="callout">
                  <div className="kicker">Best for</div>
                  <div className="small" style={{ marginTop: 4, color: "var(--ink)" }}>{t.verdict.bestFor}</div>
                </div>
                <div className="callout">
                  <div className="kicker">Not for</div>
                  <div className="small" style={{ marginTop: 4, color: "var(--ink)" }}>{t.verdict.notFor}</div>
                </div>
              </div>
            </div>
          </div>

          {/* 1. Seven dimensions + Radar */}
          <section style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>01 · Complexity breakdown</Kicker>
                <h2 className="h2">Difficulty across 7 engineering dimensions</h2>
              </div>
              <span className="tiny mono muted">{scoreExplanation(t)}</span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(260px, 0.9fr)", gap: 20, alignItems: "center" }} className="dim-grid">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Dimension</th>
                      <th>Score</th>
                      <th>Why</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DIMENSIONS.map((d) => {
                      const val = t.dimensions[d.key];
                      return (
                        <tr key={d.key}>
                          <td><strong>{d.label}</strong></td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <DScore score={val.score} />
                          </td>
                          <td>
                            {val.reason}{" "}
                            {val.evidence.map((id) => (
                              <a key={id} href={`#fact-${id}`} className="tag observed" style={{ marginLeft: 4 }}>{id}</a>
                            ))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="card" style={{ display: "grid", placeItems: "center", padding: 20 }}>
                <RadarChart series={[{ name: t.name, dimensions: t.dimensions, color: "var(--accent)" }]} size={300} />
              </div>
            </div>
          </section>

          {/* 2. Interactive Estimate Calculator */}
          <section id="calculator" style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>02 · Time &amp; budget</Kicker>
                <h2 className="h2">Interactive build estimator</h2>
              </div>
              <span className="small muted">Biggest uncertainty: {t.biggestUncertainty}</span>
            </div>
            <EstimateCalculator teardown={t} calibrationRatio={cal.ratio} calibrationCount={cal.n} />
          </section>

          {/* 3. Hard problems & Non-software moat */}
          <section style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>03 · Bottlenecks</Kicker>
                <h2 className="h2">What is actually hard</h2>
              </div>
            </div>
            <div className="grid c3">
              {t.hardProblems.map((h, i) => (
                <div key={h.title} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div className="row between">
                    <span className="kicker accent">0{i + 1} · {h.type}</span>
                    <span className={`tag ${h.difficulty === "extreme" || h.difficulty === "high" ? "accent" : ""}`}>{h.difficulty}</span>
                  </div>
                  <h3 className="h3">{h.title}</h3>
                  <p className="small muted" style={{ margin: 0 }}>{h.detail}</p>
                  {h.evidence.length > 0 && (
                    <div className="row" style={{ gap: 5, marginTop: "auto" }}>
                      {h.evidence.map((id) => <a key={id} href={`#fact-${id}`} className="tag observed">{id}</a>)}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {t.moat.length > 0 && (
              <div className="callout" style={{ marginTop: 16 }}>
                <div className="kicker" style={{ marginBottom: 6 }}>What software alone cannot reproduce</div>
                <ul className="small" style={{ margin: "0 0 0 18px", padding: 0 }}>
                  {t.moat.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </div>
            )}
          </section>

          {/* 4. Interactive Architecture Blueprint */}
          <section style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>04 · Architecture</Kicker>
                <h2 className="h2">Suggested stack &amp; blueprint</h2>
              </div>
            </div>
            <ArchitectureGraph teardown={t} />
          </section>

          {/* 5. Open-source alternatives */}
          <section style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>05 · Prior art</Kicker>
                <h2 className="h2">Open-source alternatives to evaluate first</h2>
              </div>
              <Link href={`/alternatives/${t.slug}`} className="small link">Dedicated alternatives page →</Link>
            </div>
            {t.alternatives.length === 0 ? (
              <div className="card small muted">No direct open-source alternative cataloged yet for {t.name}.</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>License</th>
                      <th>What it covers</th>
                      <th>What is missing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.alternatives.map((a) => (
                      <tr key={a.name}>
                        <td>
                          <a href={a.url} target="_blank" rel="noopener noreferrer" className="link">
                            <strong>{a.name} ↗</strong>
                          </a>
                          {a.selfHostable && <div className="tiny muted">Self-hostable</div>}
                        </td>
                        <td className="mono tiny">{a.license}</td>
                        <td>{a.covers}</td>
                        <td>{a.missing}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 6. Lock-in & data portability */}
          <section style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>06 · Portability</Kicker>
                <h2 className="h2">Lock-in &amp; data export</h2>
              </div>
              <span className="tag accent">
                {lock !== null ? `${lock}/10 · ${lockInLabel(lock)}` : lockInLabel(null)}
              </span>
            </div>
            <div className="grid c2">
              {lockRows.map((row) => (
                <div key={row.label} className="card">
                  <div className="row between" style={{ marginBottom: 6 }}>
                    <strong style={{ color: "var(--ink)" }}>{row.label}</strong>
                    <span className="mono small">{row.points}/{row.max} · {row.status}</span>
                  </div>
                  <p className="small muted" style={{ margin: 0 }}>{row.note}</p>
                  {row.evidence.length > 0 && (
                    <div className="row" style={{ gap: 5, marginTop: 8 }}>
                      {row.evidence.map((id) => <a key={id} href={`#fact-${id}`} className="tag observed">{id}</a>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 7. Kickoff prompt + AGENTS.md */}
          <section style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>07 · Start building</Kicker>
                <h2 className="h2">Kickoff prompt &amp; AGENTS.md</h2>
              </div>
              <span className="small muted">Ready for Claude Code, Cursor, or Antigravity</span>
            </div>
            <KickoffBox slug={t.slug} prompt={prompt} agentsMd={agentsMd} />
          </section>

          {/* 8. Evidence & Sources */}
          <section id="evidence" style={{ marginBottom: 42 }}>
            <div className="section-head">
              <div>
                <Kicker>08 · Grounding</Kicker>
                <h2 className="h2">Sources &amp; evidence facts ({t.facts.length})</h2>
              </div>
              <span className="tiny muted">Public pages only · no logins · respects robots.txt</span>
            </div>

            <div className="grid c2" style={{ alignItems: "start" }}>
              <div className="card">
                <div className="kicker" style={{ marginBottom: 10 }}>Fetched sources ({t.sources.length})</div>
                <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
                  {t.sources.map((s) => (
                    <div key={s.id} className="row between small" style={{ gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <span className="tag mono" style={{ marginRight: 6 }}>{s.id}</span>
                        <span className="tag" style={{ marginRight: 6 }}>{s.kind}</span>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="link">
                          {s.title || s.url}
                        </a>
                      </div>
                      <span className="tiny mono muted">{s.fetchedAt}</span>
                    </div>
                  ))}
                </div>

                {t.gaps.length > 0 && (
                  <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--rule)" }}>
                    <div className="kicker" style={{ marginBottom: 6 }}>What we could not verify</div>
                    <ul className="small muted" style={{ margin: "0 0 0 18px", padding: 0 }}>
                      {t.gaps.map((g) => <li key={g}>{g}</li>)}
                    </ul>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="kicker" style={{ marginBottom: 10 }}>Evidence log</div>
                <div className="stack" style={{ "--gap": "10px", maxHeight: 420, overflowY: "auto" } as React.CSSProperties}>
                  {t.facts.map((f) => {
                    const src = f.sourceId ? sourceById.get(f.sourceId) : undefined;
                    return (
                      <div key={f.id} id={`fact-${f.id}`} style={{ paddingBottom: 10, borderBottom: "1px solid var(--rule)" }}>
                        <div className="row between" style={{ gap: 6, marginBottom: 4 }}>
                          <div className="row" style={{ gap: 6 }}>
                            <span className="mono tiny" style={{ fontWeight: 600 }}>{f.id}</span>
                            <EvidenceTag label={f.label} />
                            <span className="tag">{f.topic}</span>
                          </div>
                          {src && (
                            <a href={src.url} target="_blank" rel="noopener noreferrer" className="tiny link mono">
                              [{src.id}] ↗
                            </a>
                          )}
                        </div>
                        <div className="small" style={{ color: "var(--ink)" }}>{f.claim}</div>
                        {f.quote && (
                          <div className="tiny muted" style={{ marginTop: 4, fontStyle: "italic" }}>“{f.quote}”</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* 9. Community build logs + Version history + Badge */}
          <section style={{ marginBottom: 42 }}>
            <div className="grid c2" style={{ alignItems: "start" }}>
              <div className="stack" style={{ "--gap": "16px" } as React.CSSProperties}>
                <div>
                  <Kicker>09 · Reality check</Kicker>
                  <h2 className="h2" style={{ marginTop: 4 }}>Community build logs ({logs.length})</h2>
                  <p className="small muted" style={{ marginTop: 4 }}>{cal.label}</p>
                </div>
                {logs.length > 0 && (
                  <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
                    {logs.map((l) => (
                      <div key={l.id} className="card">
                        <div className="row between">
                          <strong>{l.author}</strong>
                          <span className="tag accent">{l.daysActual}d × {l.teamSize} dev ({l.tier})</span>
                        </div>
                        {l.stack && <div className="tiny mono muted" style={{ marginTop: 4 }}>{l.stack}</div>}
                        {l.notes && <p className="small muted" style={{ margin: "8px 0 0" }}>{l.notes}</p>}
                        {l.link && <a href={l.link} target="_blank" rel="noopener noreferrer" className="tiny link" style={{ display: "inline-block", marginTop: 6 }}>{l.link} ↗</a>}
                      </div>
                    ))}
                  </div>
                )}
                <BuildLogForm products={[{ slug: t.slug, name: t.name }]} defaultSlug={t.slug} />
              </div>

              <div className="stack" style={{ "--gap": "16px" } as React.CSSProperties}>
                <div className="card">
                  <div className="kicker">Embed difficulty badge</div>
                  <div style={{ margin: "12px 0" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/badge/${t.slug}.svg`} alt={`${t.name} difficulty badge`} height={22} />
                  </div>
                  <pre className="codeblock" style={{ fontSize: "0.75rem", padding: 12 }}>{badgeMd}</pre>
                  <div className="row between" style={{ marginTop: 10 }}>
                    <Link href="/badge" className="tiny link">All badge options →</Link>
                    <CopyButton text={badgeMd} label="Copy Markdown" />
                  </div>
                </div>

                <div className="card">
                  <div className="row between" style={{ marginBottom: 10 }}>
                    <div className="kicker">Version &amp; change history ({versions.length})</div>
                    <Link href="/changes" className="tiny link">Global changelog →</Link>
                  </div>
                  <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
                    {versions.map((v) => (
                      <div key={v.version} style={{ paddingBottom: 10, borderBottom: "1px solid var(--rule)" }}>
                        <div className="row between small">
                          <strong>v{v.version} · {v.reason || "Update"}</strong>
                          <span className="tiny mono muted">{fmtDate(v.createdAt)}</span>
                        </div>
                        {v.changes.length > 0 && (
                          <ul className="tiny muted" style={{ margin: "6px 0 0 16px", padding: 0 }}>
                            {v.changes.map((c, idx) => <li key={idx}>{c.text}</li>)}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card">
                  <div className="kicker" style={{ marginBottom: 10 }}>Compare {t.name} with</div>
                  <div className="row" style={{ gap: 6 }}>
                    {peers.map((p) => (
                      <Link key={p.slug} href={`/compare/${t.slug}-vs-${p.slug}`} className="chip">
                        vs {p.name}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </article>
      <span className="sr-only">{factById.size} cited facts</span>
    </>
  );
}
