"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RepoReadinessReport } from "@/lib/repo-analyzer";

const EXAMPLES = [
  "calcom/cal.com",
  "AppFlowy-IO/AppFlowy",
  "plausible/analytics",
  "n8n-io/n8n",
  "penpot/penpot",
  "nocodb/nocodb",
] as const;

const LANG_COLORS = [
  "var(--ink)",
  "var(--series-2)",
  "var(--accent)",
  "var(--d1)",
  "var(--d3)",
  "var(--ink-2)",
  "var(--ink-3)",
];

type ReportWithCache = RepoReadinessReport & { cached?: boolean };

function scoreColorClass(score: number): string {
  if (score >= 75) return "d1";
  if (score >= 55) return "d3";
  return "d5";
}

function axisColorClass(score: number): string {
  if (score >= 16) return "d1";
  if (score >= 12) return "d2";
  if (score >= 9) return "d3";
  if (score >= 6) return "d4";
  return "d5";
}

function fmtNumber(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtDateShort(iso: string | null): string {
  if (!iso) return "Unknown";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Unknown";
  return new Date(ms).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function ForkReadinessClient({ initialRepo = "" }: { initialRepo?: string }) {
  const [repoInput, setRepoInput] = useState(initialRepo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ReportWithCache | null>(null);
  const autoRan = useRef(false);

  const analyze = useCallback(async (target: string, force = false) => {
    const clean = target.trim();
    if (!clean) return;
    setRepoInput(clean);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/repo-analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ repo: clean, force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not analyze repository");
      const nextReport = data as ReportWithCache;
      setReport(nextReport);
      if (typeof window !== "undefined") {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("repo", nextReport.fullName);
        window.history.replaceState(null, "", `${nextUrl.pathname}?${nextUrl.searchParams.toString()}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to analyze repository");
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const trimmed = initialRepo.trim();
    if (trimmed && !autoRan.current) {
      autoRan.current = true;
      void analyze(trimmed);
    }
  }, [initialRepo, analyze]);

  const verdictTone = report ? scoreColorClass(report.score) : "d3";

  return (
    <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          void analyze(repoInput);
        }}
      >
        <input
          type="text"
          placeholder="Enter a GitHub repo or URL (e.g. calcom/cal.com, https://github.com/penpot/penpot)"
          value={repoInput}
          onChange={(e) => setRepoInput(e.target.value)}
          aria-label="GitHub repository to analyze"
        />
        <button type="submit" className="btn accent" disabled={loading || !repoInput.trim()}>
          {loading ? (
            <>
              <span className="spinner" /> Analyzing…
            </>
          ) : (
            "Analyze repo →"
          )}
        </button>
      </form>

      <div className="row" style={{ gap: 6 }}>
        <span className="tiny faint">Examples:</span>
        {EXAMPLES.map((example) => {
          const active = report?.fullName.toLowerCase() === example.toLowerCase();
          return (
            <button
              key={example}
              type="button"
              className="chip"
              aria-pressed={active}
              onClick={() => void analyze(example)}
              disabled={loading}
            >
              {example}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="callout accent" role="alert" style={{ color: "var(--d5)" }}>
          {error}
        </div>
      )}

      {report && (
        <div className="stack" style={{ "--gap": "24px" } as React.CSSProperties}>
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <div style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <h2 className="h2">{report.fullName}</h2>
                {report.metrics.archived && <span className="tag accent">archived</span>}
                <span className={`tag ${report.cached ? "stated" : "observed"}`}>
                  {report.cached ? "cached" : "live"}
                </span>
              </div>
              {report.description && (
                <p className="small muted" style={{ marginTop: 4, maxWidth: "62ch" }}>
                  {report.description}
                </p>
              )}
              <div className="tiny faint" style={{ marginTop: 4 }}>
                Default branch <span className="mono">{report.metrics.defaultBranch}</span> · Last push{" "}
                {report.metrics.daysSinceLastPush === null
                  ? "unknown"
                  : report.metrics.daysSinceLastPush === 0
                    ? "today"
                    : `${report.metrics.daysSinceLastPush}d ago`}
                {report.metrics.latestRelease ? ` · Latest release ${report.metrics.latestRelease.tag}` : ""}
              </div>
            </div>

            <div className="row" style={{ gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => void analyze(report.fullName, true)}
                disabled={loading}
              >
                Re-analyze
              </button>
              <a
                href={report.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn ghost sm"
              >
                GitHub ↗
              </a>
            </div>
          </div>

          <div className="stat-strip">
            <div className="stat-cell">
              <div className="tiny faint">Fork-Readiness score</div>
              <div
                className={`num ${verdictTone}`}
                style={{ fontSize: "1.7rem", fontWeight: 500, marginTop: 4, color: "var(--dcol)" }}
              >
                {report.score}
                <span className="small faint" style={{ fontWeight: 400 }}>/100</span>
              </div>
              <div className="tiny faint">{report.verdict}</div>
            </div>

            <div className="stat-cell">
              <div className="tiny faint">License</div>
              <div className="num" style={{ fontSize: "1.45rem", fontWeight: 500, marginTop: 6 }}>
                {report.metrics.licenseSpdx}
              </div>
              <div className="tiny faint">{report.metrics.licenseName}</div>
            </div>

            <div className="stat-cell">
              <div className="tiny faint">Stars / Forks</div>
              <div className="num" style={{ fontSize: "1.45rem", fontWeight: 500, marginTop: 6 }}>
                {fmtNumber(report.metrics.stars)}
                <span className="small faint" style={{ fontWeight: 400 }}> / {fmtNumber(report.metrics.forks)}</span>
              </div>
              <div className="tiny faint">
                {fmtNumber(report.metrics.openIssues)} open issues · {report.metrics.commitsLast30d} commits (30d)
              </div>
            </div>
          </div>

          <div className={`callout ${report.score < 55 ? "accent" : ""}`}>
            <div className="row between" style={{ marginBottom: 4 }}>
              <strong style={{ fontWeight: 500 }}>{report.verdict}</strong>
              <span className="tiny mono faint">Analyzed {fmtDateShort(report.analyzedAt)}</span>
            </div>
            <p className="small" style={{ color: "var(--ink-2)" }}>
              {report.rationale}
            </p>
          </div>

          <div>
            <div className="row between" style={{ marginBottom: 10 }}>
              <h3 className="h3">5-axis breakdown</h3>
              <span className="tiny faint">20 points per axis · deterministic rules</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Axis</th>
                    <th>Signal</th>
                    <th style={{ width: 140 }}>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {report.axes.map((axis) => {
                    const col = axisColorClass(axis.score);
                    const pct = Math.round((axis.score / axis.max) * 100);
                    return (
                      <tr key={axis.key}>
                        <td>
                          <strong>{axis.label}</strong>
                          <span className="tiny faint" style={{ display: "block", marginTop: 2 }}>
                            {axis.detail}
                          </span>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span className="tag">{axis.signal}</span>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <div className="row" style={{ gap: 10, justifyContent: "flex-end", flexWrap: "nowrap" }}>
                            <span className="meter" style={{ width: 64, display: "inline-block" }} aria-hidden>
                              <span className={col} style={{ width: `${pct}%`, background: "var(--dcol)" }} />
                            </span>
                            <span className={`num ${col}`} style={{ color: "var(--dcol)", minWidth: 42, textAlign: "right" }}>
                              {axis.score}/{axis.max}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {report.languages.length > 0 && (
            <div>
              <div className="row between" style={{ marginBottom: 10 }}>
                <h3 className="h3">Language composition</h3>
                <span className="tiny faint">{report.languages.length} primary languages</span>
              </div>
              <div
                style={{
                  display: "flex",
                  height: 8,
                  borderRadius: 99,
                  overflow: "hidden",
                  background: "var(--surface-subtle)",
                  gap: 1,
                }}
                role="img"
                aria-label={`Languages: ${report.languages.map((l) => `${l.name} ${l.pct}%`).join(", ")}`}
              >
                {report.languages.map((lang, idx) => (
                  <span
                    key={lang.name}
                    title={`${lang.name}: ${lang.pct}%`}
                    style={{
                      width: `${Math.max(lang.pct, 0.8)}%`,
                      background: LANG_COLORS[idx % LANG_COLORS.length],
                      display: "block",
                    }}
                  />
                ))}
              </div>
              <div className="row" style={{ gap: 14, marginTop: 10 }}>
                {report.languages.map((lang, idx) => (
                  <span key={lang.name} className="row tiny" style={{ gap: 6 }}>
                    <span
                      aria-hidden
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: LANG_COLORS[idx % LANG_COLORS.length],
                        display: "inline-block",
                      }}
                    />
                    <span style={{ color: "var(--ink)" }}>{lang.name}</span>
                    <span className="num faint">{lang.pct}%</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="h3" style={{ marginBottom: 10 }}>Repository signals</h3>
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  <tr>
                    <td>Top contributor share</td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {report.metrics.topContributorSharePct !== null
                        ? `${report.metrics.topContributorSharePct}%${report.metrics.topContributor ? ` (${report.metrics.topContributor})` : ""}`
                        : "Unavailable"}
                    </td>
                  </tr>
                  <tr>
                    <td>Recent commit activity</td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {report.metrics.commitsLast30d} in last 30d ({report.metrics.commitsSampled} sampled)
                    </td>
                  </tr>
                  <tr>
                    <td>Latest release</td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {report.metrics.latestRelease
                        ? `${report.metrics.latestRelease.tag} · ${fmtDateShort(report.metrics.latestRelease.publishedAt)}`
                        : "No tagged releases"}
                    </td>
                  </tr>
                  <tr>
                    <td>Created / Last pushed</td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {fmtDateShort(report.metrics.createdAt)} · {fmtDateShort(report.metrics.pushedAt)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
