import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { calibration, getTeardown, incrementViews, listBuildLogs, listSummaries, listVersions } from "@/lib/repo";
import { DIMENSIONS, type Teardown } from "@/lib/schema";
import {
  DIFFICULTY_LABELS,
  fmtRange,
  lockInBreakdown,
  lockInLabel,
  lockInScore,
  overallScore,
  scoreExplanation,
  tierDays,
} from "@/lib/scoring";
import { findArchitecturalTwins } from "@/lib/similarity";
import { parseGitHubRepo } from "@/lib/repo-analyzer";
import { APPROACH_LABEL, SITE, categorySlug, fmtDate } from "@/lib/site";
import { buildAgentsMd, buildKickoffPrompt } from "@/lib/kickoff";
import { ArchitectureGraph } from "@/components/ArchitectureGraph";
import { EstimateCalculator } from "@/components/EstimateCalculator";
import { RadarChart } from "@/components/RadarChart";
import { CopyButton, KickoffBox, RefreshButton, WatchButton } from "@/components/TeardownActions";
import { BuildLogForm } from "@/components/BuildLogForm";
import { DScore, EvidenceTag, JsonLd, MonoLogo } from "@/components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTeardown(slug);
  if (!t) return { title: "Not found" };
  const score = overallScore(t);
  return {
    title: `Can you rebuild ${t.name}? Difficulty ${score}/5 (${DIFFICULTY_LABELS[score]})`,
    description: `${t.name} teardown: ${score}/5 rebuild difficulty, ${fmtRange(tierDays(t, "mvp"))} MVP with AI coding agents, architecture, bottlenecks, and open-source alternatives.`,
    alternates: { canonical: `/${t.slug}` },
  };
}

export default async function TeardownPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTeardown(slug);
  if (!t) notFound();

  incrementViews(slug).catch(() => {});

  const c = await db();
  const [versions, logs, cal, allSummaries, allRows] = await Promise.all([
    listVersions(slug),
    listBuildLogs(slug),
    calibration(slug),
    listSummaries(),
    c.execute("SELECT data FROM teardowns"),
  ]);

  const allTeardowns = allRows.rows.map((r) => JSON.parse(String(r.data)) as Teardown);
  const twins = findArchitecturalTwins(t, allTeardowns, 3);

  const score = overallScore(t);
  const coreDays = tierDays(t, "core");
  const mvpDays = tierDays(t, "mvp");
  const parityDays = tierDays(t, "parity");
  const lock = lockInScore(t);
  const lockRows = lockInBreakdown(t);
  const totalFacts = t.facts.length;
  const sourceLinkedFacts = t.facts.filter((f) => Boolean(f.sourceId)).length;
  const quotedFacts = t.facts.filter((f) => Boolean(f.sourceId && f.quote && f.quote.trim().length > 0)).length;
  const sourceLabel = `${t.sources.length} ${t.sources.length === 1 ? "source" : "sources"}`;
  const evidenceSummary =
    totalFacts === 0
      ? `${sourceLabel} · 0 facts`
      : quotedFacts === totalFacts
        ? `${sourceLabel} · ${quotedFacts}/${totalFacts} quoted`
        : `${sourceLabel} · ${sourceLinkedFacts}/${totalFacts} source-linked · ${quotedFacts} quoted`;
  const prompt = buildKickoffPrompt(t);
  const agentsMd = buildAgentsMd(t);
  const badgeUrl = `${SITE.url}/badge/${t.slug}.svg`;
  const badgeMd = `[![${t.name} rebuild difficulty on ${SITE.name}](${badgeUrl})](${SITE.url}/${t.slug})`;

  const peers = allSummaries
    .filter((s) => s.slug !== t.slug)
    .sort((a, b) => (a.category === t.category ? -1 : 1) - (b.category === t.category ? -1 : 1))
    .slice(0, 4);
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
          {/* Top navigation bar */}
          <div className="row between" style={{ marginBottom: 24 }}>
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

          {/* Reading-first 2-column handbook layout with sticky outline */}
          <div className="doc-layout">
            <aside className="doc-toc" aria-label="On this page">
              <a href="#verdict">Verdict</a>
              <a href="#dimensions">7 dimensions</a>
              <a href="#estimator">Estimator</a>
              <a href="#bottlenecks">Bottlenecks</a>
              <a href="#architecture">Architecture</a>
              <a href="#alternatives">Open source</a>
              <a href="#twins">Architectural twins</a>
              <a href="#portability">Portability</a>
              <a href="#kickoff">AGENTS.md</a>
              <a href="#evidence">Evidence ({t.facts.length})</a>
              <a href="#logs">Build logs ({logs.length})</a>
            </aside>

            <div className="stack" style={{ "--gap": "44px", minWidth: 0 } as React.CSSProperties}>
              {/* Header + Summary strip */}
              <header id="verdict">
                <div className="row" style={{ gap: 14, alignItems: "center", marginBottom: 12 }}>
                  <MonoLogo name={t.name} size={44} />
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, alignItems: "center" }}>
                      <h1 className="h1">{t.name}</h1>
                      {t.mode === "heuristic" && (
                        <span className="tag inferred" title="Generated from public page heuristics without full LLM verification">
                          heuristic draft
                        </span>
                      )}
                    </div>
                    <div className="tiny faint" style={{ marginTop: 2 }}>
                      <a href={t.url} target="_blank" rel="noopener noreferrer" className="link mono">{t.domain} ↗</a>
                      {" · "}{t.category}
                      {" · "}v{t.version}
                      {" · "}{evidenceSummary}
                      {" · "}Researched {fmtDate(t.researchedAt)}
                    </div>
                  </div>
                </div>

                <p className="lede" style={{ marginBottom: 22 }}>{t.tagline}</p>

                <div className="stat-strip" style={{ marginBottom: 24 }}>
                  <div className="stat-cell">
                    <div className="tiny faint">Difficulty</div>
                    <div style={{ marginTop: 4 }}><DScore score={score} size="1.7rem" showLabel /></div>
                    <div className="tiny faint" style={{ marginTop: 2 }}>{t.confidence} confidence</div>
                  </div>
                  <div className="stat-cell">
                    <div className="tiny faint">MVP timeline (1 dev + AI)</div>
                    <div className="num" style={{ fontSize: "1.7rem", fontWeight: 500, marginTop: 4 }}>{fmtRange(mvpDays, "d")}</div>
                    <div className="tiny faint" style={{ marginTop: 2 }}>Core {fmtRange(coreDays, "d")} · Parity {fmtRange(parityDays, "d")}</div>
                  </div>
                  <div className="stat-cell">
                    <div className="tiny faint">Portability</div>
                    <div className="num" style={{ fontSize: "1.7rem", fontWeight: 500, marginTop: 4 }}>
                      {lock !== null ? `${lock}/10` : "n/a"}
                    </div>
                    <div className="tiny faint" style={{ marginTop: 2 }}>{lockInLabel(lock)}</div>
                  </div>
                </div>

                {/* Editorial Verdict */}
                <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
                  <div className="tiny" style={{ color: "var(--accent)" }}>Verdict · {APPROACH_LABEL[t.verdict.approach]}</div>
                  <h2 className="h2">{t.verdict.headline}</h2>
                  <p className="muted" style={{ maxWidth: "66ch" }}>{t.verdict.rationale}</p>
                  <div className="grid c2" style={{ marginTop: 6, "--gap": "20px" } as React.CSSProperties}>
                    <div style={{ paddingTop: 12, borderTop: "1px solid var(--line)" }}>
                      <div className="tiny faint" style={{ marginBottom: 4 }}>Best for</div>
                      <p className="small muted">{t.verdict.bestFor}</p>
                    </div>
                    <div style={{ paddingTop: 12, borderTop: "1px solid var(--line)" }}>
                      <div className="tiny faint" style={{ marginBottom: 4 }}>Not for</div>
                      <p className="small muted">{t.verdict.notFor}</p>
                    </div>
                  </div>
                </div>
              </header>

              {/* 7 Dimensions + Radar */}
              <section id="dimensions">
                <div className="section-head">
                  <h2 className="h2">Difficulty across 7 dimensions</h2>
                  <span className="tiny mono faint">{scoreExplanation(t)}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(240px, 0.85fr)", gap: 28, alignItems: "center" }} className="dim-grid">
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Dimension</th>
                          <th>Score</th>
                          <th>Rationale</th>
                        </tr>
                      </thead>
                      <tbody>
                        {DIMENSIONS.map((d) => {
                          const val = t.dimensions[d.key];
                          return (
                            <tr key={d.key}>
                              <td style={{ whiteSpace: "nowrap" }}><strong>{d.label}</strong></td>
                              <td style={{ whiteSpace: "nowrap" }}><DScore score={val.score} /></td>
                              <td>
                                {val.reason}
                                {val.evidence.map((id) => (
                                  <a key={id} href={`#fact-${id}`} className="cite">[{id}]</a>
                                ))}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ display: "grid", placeItems: "center" }}>
                    <RadarChart series={[{ name: t.name, dimensions: t.dimensions, color: "var(--accent)" }]} size={270} />
                  </div>
                </div>
              </section>

              {/* Interactive Estimator */}
              <section id="estimator">
                <div className="section-head">
                  <h2 className="h2">Estimate your build</h2>
                  <span className="tiny faint">Uncertainty: {t.biggestUncertainty}</span>
                </div>
                <EstimateCalculator teardown={t} calibrationRatio={cal.ratio} calibrationCount={cal.n} />
              </section>

              {/* Hard problems */}
              <section id="bottlenecks">
                <div className="section-head">
                  <h2 className="h2">What is actually hard</h2>
                </div>
                <div style={{ borderTop: "1px solid var(--line)" }}>
                  {t.hardProblems.map((h) => (
                    <div key={h.title} style={{ padding: "16px 0", borderBottom: "1px solid var(--line)" }}>
                      <div className="row between" style={{ marginBottom: 6 }}>
                        <h3 className="h3">{h.title}</h3>
                        <span className="tiny mono faint">
                          {h.type} · <span style={{ color: h.difficulty === "extreme" || h.difficulty === "high" ? "var(--accent)" : undefined }}>{h.difficulty}</span>
                        </span>
                      </div>
                      <p className="small muted" style={{ maxWidth: "68ch" }}>
                        {h.detail}
                        {h.evidence.map((id) => (
                          <a key={id} href={`#fact-${id}`} className="cite">[{id}]</a>
                        ))}
                      </p>
                    </div>
                  ))}
                </div>

                {t.moat.length > 0 && (
                  <div style={{ marginTop: 16 }}>
                    <div className="tiny faint" style={{ marginBottom: 6 }}>What software alone cannot reproduce</div>
                    <ul className="small muted" style={{ margin: "0 0 0 18px", padding: 0 }}>
                      {t.moat.map((m) => <li key={m} style={{ marginBottom: 4 }}>{m}</li>)}
                    </ul>
                  </div>
                )}
              </section>

              {/* Architecture + Interactive Failure-Mode Simulator */}
              <section id="architecture">
                <div className="section-head">
                  <h2 className="h2">Architecture &amp; failure-mode simulator</h2>
                  <span className="tiny faint">Toggle stress scenarios to inspect layer bottlenecks</span>
                </div>
                <ArchitectureGraph teardown={t} />
              </section>

              {/* Open-source alternatives with 1-click Fork-Readiness analyzer */}
              <section id="alternatives">
                <div className="section-head">
                  <h2 className="h2">Open-source alternatives</h2>
                  <Link href={`/alternatives/${t.slug}`} className="tiny link">Standalone page →</Link>
                </div>
                {t.alternatives.length === 0 ? (
                  <p className="small faint">No direct open-source alternative cataloged yet.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Project</th>
                          <th>License</th>
                          <th>Covers</th>
                          <th>Missing</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.alternatives.map((a) => {
                          const gh = parseGitHubRepo(a.url);
                          return (
                            <tr key={a.name}>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <a href={a.url} target="_blank" rel="noopener noreferrer" className="link"><strong>{a.name} ↗</strong></a>
                                {gh && (
                                  <div style={{ marginTop: 4 }}>
                                    <Link href={`/tools/fork-readiness?repo=${encodeURIComponent(`${gh.owner}/${gh.repo}`)}`} className="tiny link">
                                      Audit fork-readiness →
                                    </Link>
                                  </div>
                                )}
                              </td>
                              <td className="mono tiny">{a.license}</td>
                              <td>{a.covers}</td>
                              <td>{a.missing}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Architectural Twins */}
              {twins.length > 0 && (
                <section id="twins">
                  <div className="section-head">
                    <h2 className="h2">Architectural twins</h2>
                    <span className="tiny faint">Highest structural overlap across 7 axes, stack &amp; bottlenecks</span>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>Overlap</th>
                          <th>Shared engineering pattern</th>
                          <th style={{ textAlign: "right" }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {twins.map((tw) => (
                          <tr key={tw.slug}>
                            <td style={{ whiteSpace: "nowrap" }}>
                              <Link href={`/${tw.slug}`} className="link"><strong>{tw.name}</strong></Link>
                              <div className="tiny faint">{tw.category} · <DScore score={tw.score} /></div>
                            </td>
                            <td className="num" style={{ whiteSpace: "nowrap", color: "var(--ink)" }}>{tw.similarityPct}%</td>
                            <td className="small">{tw.sharedPattern}</td>
                            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              <Link href={`/compare/${t.slug}-vs-${tw.slug}`} className="tiny link">Compare →</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Portability */}
              <section id="portability">
                <div className="section-head">
                  <h2 className="h2">Lock-in &amp; data portability</h2>
                  <span className="num small">{lock !== null ? `${lock}/10 · ${lockInLabel(lock)}` : lockInLabel(null)}</span>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <tbody>
                      {lockRows.map((row) => (
                        <tr key={row.label}>
                          <td style={{ width: 160 }}><strong>{row.label}</strong></td>
                          <td className="mono tiny" style={{ width: 110 }}>{row.points}/{row.max} · {row.status}</td>
                          <td>
                            {row.note}
                            {row.evidence.map((id) => <a key={id} href={`#fact-${id}`} className="cite">[{id}]</a>)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Kickoff & AGENTS.md */}
              <section id="kickoff">
                <div className="section-head">
                  <h2 className="h2">Starter prompt &amp; AGENTS.md</h2>
                  <span className="tiny faint">Claude Code · Cursor · Antigravity</span>
                </div>
                <KickoffBox slug={t.slug} prompt={prompt} agentsMd={agentsMd} />
              </section>

              {/* Evidence & Sources */}
              <section id="evidence">
                <div className="section-head">
                  <h2 className="h2">Sources &amp; evidence ({t.facts.length})</h2>
                  <span className="tiny faint">
                    {quotedFacts}/{totalFacts} verbatim quoted · {sourceLinkedFacts}/{totalFacts} source-linked · public pages only
                  </span>
                </div>

                <div className="stack" style={{ "--gap": "24px" } as React.CSSProperties}>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Fact</th>
                          <th>Type</th>
                          <th>Claim &amp; verbatim quote</th>
                          <th>Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.facts.map((f) => {
                          const src = f.sourceId ? sourceById.get(f.sourceId) : undefined;
                          return (
                            <tr key={f.id} id={`fact-${f.id}`}>
                              <td className="mono tiny" style={{ whiteSpace: "nowrap" }}>{f.id}</td>
                              <td style={{ whiteSpace: "nowrap" }}><EvidenceTag label={f.label} /></td>
                              <td>
                                <span style={{ color: "var(--ink)" }}>{f.claim}</span>
                                {f.quote && <div className="tiny faint" style={{ marginTop: 3 }}>“{f.quote}”</div>}
                              </td>
                              <td className="mono tiny" style={{ whiteSpace: "nowrap" }}>
                                {src ? <a href={src.url} target="_blank" rel="noopener noreferrer" className="link">{src.id} ↗</a> : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {t.gaps.length > 0 && (
                    <div>
                      <div className="tiny faint" style={{ marginBottom: 6 }}>What we could not verify</div>
                      <ul className="small faint" style={{ margin: "0 0 0 18px", padding: 0 }}>
                        {t.gaps.map((g) => <li key={g}>{g}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              </section>

              {/* Community build logs + Badge + Versions */}
              <section id="logs">
                <div className="section-head">
                  <h2 className="h2">Community build logs ({logs.length})</h2>
                  <span className="tiny faint">{cal.label}</span>
                </div>

                {logs.length > 0 && (
                  <div style={{ borderTop: "1px solid var(--line)", marginBottom: 20 }}>
                    {logs.map((l) => (
                      <div key={l.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
                        <div className="row between">
                          <strong>{l.author}</strong>
                          <span className="mono tiny">{l.daysActual}d × {l.teamSize} dev ({l.tier})</span>
                        </div>
                        {l.stack && <div className="tiny mono faint" style={{ marginTop: 2 }}>{l.stack}</div>}
                        {l.notes && <p className="small muted" style={{ marginTop: 6 }}>{l.notes}</p>}
                      </div>
                    ))}
                  </div>
                )}

                <BuildLogForm products={[{ slug: t.slug, name: t.name }]} defaultSlug={t.slug} />

                <div className="grid c2" style={{ marginTop: 28, paddingTop: 24, borderTop: "1px solid var(--line)" }}>
                  <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
                    <div className="tiny faint">Embed SVG badge</div>
                    <div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/badge/${t.slug}.svg`} alt={`${t.name} difficulty badge`} height={22} />
                    </div>
                    <div className="row" style={{ gap: 8 }}>
                      <CopyButton text={badgeMd} label="Copy Markdown" />
                      <Link href="/badge" className="tiny link">All badges →</Link>
                    </div>
                  </div>

                  <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
                    <div className="tiny faint">Version history ({versions.length})</div>
                    {versions.slice(0, 3).map((v) => (
                      <div key={v.version} className="row between small">
                        <span>v{v.version} · {v.reason || "Update"}</span>
                        <span className="tiny mono faint">{fmtDate(v.createdAt)}</span>
                      </div>
                    ))}
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      {peers.slice(0, 3).map((p) => (
                        <Link key={p.slug} href={`/compare/${t.slug}-vs-${p.slug}`} className="chip">
                          vs {p.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </article>
    </>
  );
}
