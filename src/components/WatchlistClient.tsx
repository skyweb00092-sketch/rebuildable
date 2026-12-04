"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { TeardownSummary } from "@/lib/schema";
import type { RepoAlertRow, RepoDiffItem, RepoSnapshotRow, WatchedRepoSummary } from "@/lib/repo";
import { fmtDate } from "@/lib/site";

const SAMPLE_REPOS = [
  "calcom/cal.com",
  "n8n-io/n8n",
  "AppFlowy-IO/AppFlowy",
  "hashicorp/terraform",
  "plausible/analytics",
];

function scoreTone(score: number, restricted: boolean): string {
  if (restricted || score < 55) return "var(--d5)";
  if (score >= 80) return "var(--d1)";
  return "var(--d3)";
}

function severityColor(sev: RepoDiffItem["severity"]): string {
  if (sev === "high") return "var(--d5)";
  if (sev === "medium") return "var(--d3)";
  return "var(--ink-2)";
}

export function WatchlistClient({ all }: { all: TeardownSummary[] }) {
  const [repos, setRepos] = useState<WatchedRepoSummary[]>([]);
  const [alerts, setAlerts] = useState<RepoAlertRow[]>([]);
  const [slugs, setSlugs] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyRepo, setBusyRepo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedFeed, setCopiedFeed] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/watchlist");
      const d = await r.json();
      setRepos(d.repos || []);
      setAlerts(d.alerts || []);
      setSlugs(d.slugs || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const addOrRefresh = async (repoName: string, action: "add" | "refresh" = "add") => {
    const clean = repoName.trim();
    if (!clean) return;
    setError(null);
    setBusyRepo(clean);
    try {
      const r = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ repo: clean, action }),
      });
      const d = await r.json();
      if (!r.ok) {
        setError(d.error || "Could not analyze repository");
        return;
      }
      setRepos(d.repos || []);
      setAlerts(d.alerts || []);
      if (action === "add") setInput("");
    } catch {
      setError("Network error while checking repository.");
    } finally {
      setBusyRepo(null);
    }
  };

  const removeRepo = async (repoName: string) => {
    setError(null);
    setBusyRepo(repoName);
    try {
      const r = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ repo: repoName, action: "remove" }),
      });
      const d = await r.json();
      if (r.ok) {
        setRepos(d.repos || []);
        setAlerts(d.alerts || []);
      }
    } finally {
      setBusyRepo(null);
    }
  };

  const copyFeedUrl = async (repo?: string) => {
    const path = repo ? `/api/watchlist/feed.xml?repo=${encodeURIComponent(repo)}` : "/api/watchlist/feed.xml";
    const full = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(full);
      setCopiedFeed(true);
      setTimeout(() => setCopiedFeed(false), 2000);
    } catch {
      // Ignore clipboard failures in headless browsers
    }
  };

  const toggleSlug = async (slug: string) => {
    const r = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug }),
    });
    const d = await r.json();
    if (r.ok) setSlugs(d.slugs || []);
  };

  const bySlug = new Map(all.map((a) => [a.slug, a]));
  const watchedTeardowns = slugs.map((s) => bySlug.get(s)).filter((x): x is TeardownSummary => Boolean(x));

  return (
    <div className="stack" style={{ "--gap": "28px" } as React.CSSProperties}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          addOrRefresh(input, "add");
        }}
        className="row"
        style={{ gap: 8, maxWidth: 680, flexWrap: "nowrap" }}
      >
        <input
          type="text"
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Add GitHub repo to watch (e.g. calcom/cal.com or https://github.com/n8n-io/n8n)"
          aria-label="GitHub repository to watch"
        />
        <button type="submit" className="btn primary" style={{ flexShrink: 0 }} disabled={Boolean(busyRepo) || !input.trim()}>
          {busyRepo && busyRepo === input.trim() ? "Checking…" : "Watch repo"}
        </button>
      </form>

      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: -14 }}>
        <span className="tiny muted">Quick watch:</span>
        {SAMPLE_REPOS.map((sample) => (
          <button
            key={sample}
            type="button"
            className="chip"
            disabled={Boolean(busyRepo)}
            onClick={() => addOrRefresh(sample, "add")}
          >
            + {sample}
          </button>
        ))}
      </div>

      {error && (
        <div
          className="small"
          style={{
            padding: "10px 14px",
            border: "1px solid var(--d5)",
            borderRadius: "var(--radius)",
            color: "var(--d5)",
            background: "var(--surface)",
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="small muted">Loading watched repositories…</div>
      ) : repos.length === 0 ? (
        <div
          style={{
            padding: "28px 20px",
            borderTop: "1px solid var(--border)",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <p style={{ color: "var(--ink)", fontWeight: 500, marginBottom: 6 }}>No repositories watched yet</p>
          <p className="small muted">
            Add any public GitHub repository above (or click <strong>Watch repo</strong> inside{" "}
            <Link href="/tools/fork-readiness" className="link">Fork-readiness</Link>) to capture a baseline snapshot.
            Each refresh records dated diffs for license changes, commit velocity drops, bus-factor concentration, and releases.
          </p>
        </div>
      ) : (
        <div className="stack" style={{ "--gap": "24px" } as React.CSSProperties}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>Score</th>
                  <th>License &amp; gate</th>
                  <th>30d commits</th>
                  <th>Top dev share</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {repos.map((item) => {
                  const snap = item.latest;
                  return (
                    <tr key={item.repo}>
                      <td>
                        <Link
                          href={`/tools/fork-readiness?repo=${encodeURIComponent(item.repo)}`}
                          className="link"
                          style={{ fontWeight: 500 }}
                        >
                          {item.repo}
                        </Link>
                        {snap && (
                          <div className="tiny muted" style={{ marginTop: 2 }}>
                            {snap.verdict} · checked {fmtDate(snap.checkedAt)}
                          </div>
                        )}
                      </td>
                      <td className="mono" style={{ fontWeight: 500, color: snap ? scoreTone(snap.score, snap.commercialRestricted) : "var(--ink-2)" }}>
                        {snap ? `${snap.score}/100` : "—"}
                      </td>
                      <td>
                        <span className="mono small">{snap ? snap.license : "—"}</span>
                        {snap?.commercialRestricted && (
                          <div className="tiny" style={{ color: "var(--d5)", marginTop: 2 }}>
                            Commercial gate active
                          </div>
                        )}
                      </td>
                      <td className="mono small">{snap ? `${snap.commits30d}` : "—"}</td>
                      <td className="mono small">{snap ? `${snap.topContributorShare}%` : "—"}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
                          <button
                            type="button"
                            className="btn ghost sm"
                            disabled={busyRepo === item.repo}
                            onClick={() => addOrRefresh(item.repo, "refresh")}
                          >
                            {busyRepo === item.repo ? "Checking…" : "Check now"}
                          </button>
                          <button
                            type="button"
                            className="btn ghost sm"
                            disabled={busyRepo === item.repo}
                            onClick={() => removeRepo(item.repo)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 18 }}>
            <div className="row between" style={{ marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
              <div>
                <h2 className="h2">Drift digest &amp; alerts</h2>
                <p className="tiny muted" style={{ marginTop: 2 }}>
                  Subscribe in Slack (<span className="mono">/feed subscribe</span>), Feedly, or any RSS reader to get notified when license, commercial gate, velocity, or maintainer share changes.
                </p>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button type="button" className="btn ghost sm" onClick={() => copyFeedUrl()}>
                  {copiedFeed ? "Copied RSS URL" : "Copy RSS URL"}
                </button>
                <a href="/api/watchlist/feed.xml" className="btn ghost sm" target="_blank" rel="noreferrer">
                  RSS feed →
                </a>
              </div>
            </div>
            {alerts.length === 0 ? (
              <p className="small muted">
                No drift alerts emitted yet for your watched repositories. Weekly checks and manual refreshes emit a digest entry whenever a watched repo changes license, commercial gate, velocity, bus factor, or release tag.
              </p>
            ) : (
              <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
                {alerts.map((a) => (
                  <div
                    key={a.id}
                    className="small"
                    style={{
                      padding: "10px 12px",
                      border: "1px solid var(--border)",
                      borderLeft: `3px solid ${severityColor(a.severity)}`,
                      borderRadius: "var(--radius)",
                      background: "var(--surface)",
                    }}
                  >
                    <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
                      <span>
                        <Link href={`/tools/fork-readiness?repo=${encodeURIComponent(a.repo)}`} className="link" style={{ fontWeight: 500 }}>
                          {a.repo}
                        </Link>
                        <span style={{ marginLeft: 8, color: severityColor(a.severity), fontWeight: 500 }}>{a.change}</span>
                      </span>
                      <span className="tiny mono muted">{fmtDate(a.createdAt)}</span>
                    </div>
                    <div className="tiny muted" style={{ marginTop: 4 }}>{a.impact}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="row between" style={{ marginBottom: 12 }}>
              <h2 className="h2">Dated snapshot &amp; change history</h2>
              <span className="tiny muted">Updated on manual check or weekly cron</span>
            </div>
            <div className="stack" style={{ "--gap": "14px" } as React.CSSProperties}>
              {repos.map((item) => (
                <div
                  key={`hist-${item.repo}`}
                  style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}
                >
                  <div className="row between" style={{ marginBottom: 8 }}>
                    <span style={{ fontWeight: 500, color: "var(--ink)" }}>{item.repo}</span>
                    <span className="tiny mono muted">
                      {item.history.length} snapshot{item.history.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
                    {item.history.map((snap: RepoSnapshotRow, idx: number) => (
                      <div key={snap.id} className="small" style={{ paddingLeft: 12, borderLeft: "1px solid var(--border)" }}>
                        <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
                          <span className="mono" style={{ color: "var(--ink)" }}>
                            {fmtDate(snap.checkedAt)} · {snap.score}/100 · {snap.license} · {snap.commits30d} commits/30d
                            {snap.latestRelease ? ` · ${snap.latestRelease}` : ""}
                          </span>
                          <span className="tiny muted">
                            {idx === item.history.length - 1 ? "Baseline snapshot" : snap.diffs.length ? `${snap.diffs.length} change${snap.diffs.length === 1 ? "" : "s"}` : "No drift detected"}
                          </span>
                        </div>
                        {snap.diffs.length > 0 && (
                          <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
                            {snap.diffs.map((d, i) => (
                              <li key={i} style={{ marginBottom: 4 }}>
                                <span style={{ color: severityColor(d.severity), fontWeight: 500 }}>{d.change}</span>
                                <span className="muted"> — {d.impact}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {watchedTeardowns.length > 0 && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 20 }}>
          <h2 className="h2" style={{ marginBottom: 10 }}>Saved teardowns</h2>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            {watchedTeardowns.map((t) => (
              <span key={t.slug} className="row" style={{ gap: 6, border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "4px 10px" }}>
                <Link href={`/${t.slug}`} className="link small">{t.name}</Link>
                <button type="button" className="tiny muted" style={{ background: "none", border: 0, cursor: "pointer" }} onClick={() => toggleSlug(t.slug)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
