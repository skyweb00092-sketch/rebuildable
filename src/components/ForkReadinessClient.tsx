"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RepoReadinessReport } from "@/lib/repo-analyzer";

const EXAMPLES = [
  "calcom/cal.com",
  "n8n-io/n8n",
  "hashicorp/terraform",
  "AppFlowy-IO/AppFlowy",
  "plausible/analytics",
  "penpot/penpot",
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

function scoreColorClass(report: RepoReadinessReport): string {
  if (report.metrics.archived) return "d5";
  if (report.commercialGate?.restricted) {
    return report.commercialGate.category === "strong_copyleft" ? "d4" : "d5";
  }
  if (report.score >= 75) return "d1";
  if (report.score >= 55) return "d3";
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

function fmtCommitCount(count: number, capped?: boolean): string {
  return capped || count >= 100 ? "100+" : String(count);
}

function includesWatchedRepo(payload: unknown, fullName: string): boolean {
  if (!payload || typeof payload !== "object") return false;
  const target = fullName.toLowerCase();
  const data = payload as Record<string, unknown>;
  const candidates: unknown[] = [];
  if (Array.isArray(data.repos)) candidates.push(...data.repos);
  if (Array.isArray(data.slugs)) candidates.push(...data.slugs);
  if (Array.isArray(data.items)) candidates.push(...data.items);
  return candidates.some((entry) => {
    if (typeof entry === "string") {
      const norm = entry.toLowerCase();
      return norm === target || norm === `gh:${target}` || norm === `repo:${target}`;
    }
    if (entry && typeof entry === "object") {
      const obj = entry as Record<string, unknown>;
      const val = typeof obj.repo === "string" ? obj.repo : typeof obj.fullName === "string" ? obj.fullName : "";
      return val.toLowerCase() === target;
    }
    return false;
  });
}

export function ForkReadinessClient({ initialRepo = "" }: { initialRepo?: string }) {
  const [repoInput, setRepoInput] = useState(initialRepo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ReportWithCache | null>(null);
  const [watching, setWatching] = useState(false);
  const [watchBusy, setWatchBusy] = useState(false);
  const [watchNotice, setWatchNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const lastAutoRanRepo = useRef<string>("");

  const analyze = useCallback(async (target: string, force = false) => {
    const clean = target.trim();
    if (!clean) return;
    lastAutoRanRepo.current = clean.toLowerCase();
    setRepoInput(clean);
    setLoading(true);
    setError(null);
    setWatchNotice(null);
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
    const fromProp = initialRepo.trim();
    const fromUrl =
      typeof window !== "undefined"
        ? (new URLSearchParams(window.location.search).get("repo") ?? "").trim()
        : "";
    const target = fromProp || fromUrl;
    if (target && lastAutoRanRepo.current !== target.toLowerCase()) {
      lastAutoRanRepo.current = target.toLowerCase();
      setRepoInput(target);
      void analyze(target);
    }
  }, [initialRepo, analyze]);

  useEffect(() => {
    if (!report?.fullName) {
      setWatching(false);
      setWatchNotice(null);
      return;
    }
    let cancelled = false;
    setWatching(false);
    setWatchNotice(null);
    fetch("/api/watchlist")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && includesWatchedRepo(d, report.fullName)) {
          setWatching(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [report?.fullName]);

  const handleWatchRepo = async () => {
    if (!report || watchBusy) return;
    setWatchBusy(true);
    setWatchNotice(null);
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ repo: report.fullName }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          typeof (payload as { error?: unknown })?.error === "string"
            ? (payload as { error: string }).error
            : "Could not save repository to watchlist.";
        setWatchNotice({ text: msg, isError: true });
        return;
      }
      const nextWatching =
        typeof (payload as { watching?: unknown })?.watching === "boolean"
          ? (payload as { watching: boolean }).watching
          : true;
      setWatching(nextWatching);
      setWatchNotice({
        text: nextWatching
          ? `Watching ${report.fullName} for license and score changes.`
          : `Removed ${report.fullName} from watchlist.`,
      });
    } catch {
      setWatchNotice({ text: "Network error while updating watchlist.", isError: true });
    } finally {
      setWatchBusy(false);
    }
  };

  const verdictTone = report ? scoreColorClass(report) : "d3";
  const isArchived = Boolean(report?.metrics?.archived);
  const archivedCap = report?.archivedGate?.scoreCap ?? 44;
  const isGateRestricted = Boolean(report?.commercialGate?.restricted);
  const isScoreCapped =
    Boolean(report) &&
    typeof report?.rawScore === "number" &&
    report.rawScore > report.score;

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
          const lower = example.toLowerCase();
          const active =
            report?.fullName.toLowerCase() === lower ||
            report?.requestedRepo?.toLowerCase() === lower;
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

              {report.renamedFrom && (
                <div
                  className="tiny muted"
                  role="status"
                  style={{
                    marginTop: 8,
                    padding: "5px 10px",
                    borderRadius: "var(--r-sm)",
                    border: "1px solid var(--line)",
                    background: "var(--surface-subtle)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    flexWrap: "wrap",
                  }}
                >
                  <span>Redirected from</span>
                  <span className="mono" style={{ color: "var(--ink)" }}>{report.renamedFrom}</span>
                  <span aria-hidden>→</span>
                  <span className="mono" style={{ color: "var(--ink)" }}>{report.fullName}</span>
                </div>
              )}

              {report.description && (
                <p className="small muted" style={{ marginTop: 6, maxWidth: "62ch" }}>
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

            <div className="stack" style={{ "--gap": "6px", alignItems: "flex-end", flexShrink: 0 } as React.CSSProperties}>
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className={`btn sm ${watching ? "accent" : "ghost"}`}
                  onClick={() => void handleWatchRepo()}
                  disabled={watchBusy}
                  aria-pressed={watching}
                >
                  {watchBusy ? "Saving…" : watching ? "Watching repo" : "Watch repo"}
                </button>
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
              {watchNotice && (
                <span
                  className="tiny"
                  role="status"
                  style={{ color: watchNotice.isError ? "var(--d5)" : "var(--ink-2)" }}
                >
                  {watchNotice.text}
                </span>
              )}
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
              <div className="tiny faint">
                {report.verdict}
                {isScoreCapped ? ` · capped from ${report.rawScore}` : ""}
              </div>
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
                {fmtNumber(report.metrics.openIssues)} open issues ·{" "}
                {fmtCommitCount(report.metrics.commitsLast30d, report.metrics.commitsLast30dCapped)} commits (30d)
              </div>
            </div>
          </div>

          {isArchived && (
            <div
              className="callout accent"
              role="note"
              style={{
                border: "1px solid var(--line-strong)",
                borderLeft: "3px solid var(--d5)",
              }}
            >
              <div className="row between" style={{ marginBottom: 4 }}>
                <strong style={{ fontWeight: 500 }}>
                  Archived repository · read-only upstream · score capped at {archivedCap}/100
                </strong>
              </div>
              <p className="small" style={{ color: "var(--ink-2)" }}>
                {report.archivedGate?.reason ??
                  "Repository is archived read-only on GitHub; no upstream security patches or PR reviews will ever land."}{" "}
                Any fork immediately becomes permanent solo maintenance.
              </p>
            </div>
          )}

          {isGateRestricted && report.commercialGate && (
            <div
              className="callout accent"
              role="note"
              style={{
                border: "1px solid var(--line-strong)",
                borderLeft: `3px solid ${report.commercialGate.category === "strong_copyleft" ? "var(--d4)" : "var(--d5)"}`,
              }}
            >
              <div className="row between" style={{ marginBottom: 4 }}>
                <strong style={{ fontWeight: 500 }}>
                  Commercial license gate · {report.commercialGate.headline}
                </strong>
                {report.commercialGate.scoreCap !== null && (
                  <span className="tiny num muted">
                    Max score {report.commercialGate.scoreCap}/100
                  </span>
                )}
              </div>
              <p className="small" style={{ color: "var(--ink-2)" }}>
                {report.commercialGate.reason}
              </p>
            </div>
          )}

          <div className={`callout ${!isGateRestricted && !isArchived && report.score < 55 ? "accent" : ""}`}>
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
                      {fmtCommitCount(report.metrics.commitsLast30d, report.metrics.commitsLast30dCapped)} commits in last 30d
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
