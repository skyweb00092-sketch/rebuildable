"use client";

import { useState } from "react";
import Link from "next/link";
import type { StackReport } from "@/lib/stack-detector";

const SAMPLES = ["vercel.com", "linear.app", "calendly.com", "stripe.com", "plausible.io"];

export function StackCheckerClient() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<(StackReport & { cached?: boolean }) | null>(null);

  const inspect = async (target: string, force = false) => {
    const clean = target.trim();
    if (!clean) return;
    setUrl(clean);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/stack-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: clean, force }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not inspect site");
      setReport(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          inspect(url);
        }}
      >
        <input
          type="text"
          placeholder="Enter any public URL (e.g. linear.app, stripe.com, cal.com)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-label="Website URL to inspect"
        />
        <button type="submit" className="btn accent" disabled={loading || !url.trim()}>
          {loading ? <><span className="spinner" /> Inspecting…</> : "Check stack →"}
        </button>
      </form>

      <div className="row" style={{ gap: 6 }}>
        <span className="tiny faint">Examples:</span>
        {SAMPLES.map((s) => (
          <button key={s} type="button" className="chip" onClick={() => inspect(s)} disabled={loading}>
            {s}
          </button>
        ))}
      </div>

      {error && <div className="small" style={{ color: "var(--d5)" }}>{error}</div>}

      {report && (
        <div className="stack" style={{ "--gap": "24px" } as React.CSSProperties}>
          <div className="row between">
            <div>
              <h2 className="h2">{report.host}</h2>
              <div className="tiny faint">{report.title} · HTTP {report.status} {report.cached ? "· cached" : "· live"}</div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn ghost sm" onClick={() => inspect(report.host, true)} disabled={loading}>
                Re-check
              </button>
              <Link href={`/generate?q=${encodeURIComponent(report.host)}`} className="btn accent sm">
                Full teardown →
              </Link>
            </div>
          </div>

          <div className="stat-strip">
            <div className="stat-cell">
              <div className="tiny faint">Detected technologies</div>
              <div className="num" style={{ fontSize: "1.6rem", fontWeight: 500, marginTop: 4 }}>{report.tech.length}</div>
              <div className="tiny faint">Headers, HTML, scripts, cookies &amp; DNS</div>
            </div>
            <div className="stat-cell">
              <div className="tiny faint">Surface clone hint</div>
              <div className={`num d${report.cloneHint.score}`} style={{ fontSize: "1.6rem", fontWeight: 500, marginTop: 4, color: "var(--dcol)" }}>
                {report.cloneHint.score}/4
              </div>
              <div className="tiny faint">{report.cloneHint.label}</div>
            </div>
            <div className="stat-cell">
              <div className="tiny faint">Security headers</div>
              <div className="num" style={{ fontSize: "1.6rem", fontWeight: 500, marginTop: 4 }}>
                {report.security.grade} <span className="small faint">({report.security.score}/100)</span>
              </div>
              <div className="tiny faint">security.txt: {report.securityTxt ? "present" : "not found"}</div>
            </div>
          </div>

          <div className="grid c2" style={{ "--gap": "28px", alignItems: "start" } as React.CSSProperties}>
            <div>
              <div className="tiny faint" style={{ marginBottom: 10 }}>Detected stack ({report.tech.length})</div>
              {report.tech.length === 0 ? (
                <p className="small faint">No known signatures matched on the public homepage.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <tbody>
                      {report.tech.map((t) => (
                        <tr key={t.name}>
                          <td>
                            <strong>{t.name}</strong>
                            <span className="tiny faint" style={{ display: "block" }}>{t.category}</span>
                          </td>
                          <td className="tiny mono faint" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            {t.confidence}% · {t.evidence}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <div className="tiny faint" style={{ marginBottom: 10 }}>Security headers</div>
              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    {report.security.checks.map((c) => (
                      <tr key={c.name}>
                        <td>
                          <strong>{c.name}</strong>
                          <span className="tiny faint" style={{ display: "block" }}>{c.note}</span>
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <span className={`tag ${c.present ? "observed" : "inferred"}`}>{c.present ? "present" : "missing"}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
