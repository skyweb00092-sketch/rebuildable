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
          {loading ? <><span className="spinner" /> Inspecting…</> : <>Check stack <span className="arrow">→</span></>}
        </button>
      </form>

      <div className="row" style={{ gap: 6 }}>
        <span className="tiny muted">Examples:</span>
        {SAMPLES.map((s) => (
          <button key={s} type="button" className="chip" onClick={() => inspect(s)} disabled={loading}>
            {s}
          </button>
        ))}
      </div>

      {error && (
        <div className="callout" style={{ borderColor: "var(--d5)", color: "var(--d5)" }}>
          {error}
        </div>
      )}

      {report && (
        <div className="stack fade-in" style={{ "--gap": "18px" } as React.CSSProperties}>
          <div className="card raised">
            <div className="row between" style={{ marginBottom: 16 }}>
              <div>
                <div className="kicker">Stack &amp; signal report</div>
                <h2 className="h2" style={{ marginTop: 4 }}>{report.host}</h2>
                <div className="small muted">{report.title} · HTTP {report.status} {report.cached ? "· cached" : "· live"}</div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn ghost sm" onClick={() => inspect(report.host, true)} disabled={loading}>
                  ↻ Re-check
                </button>
                <Link href={`/generate?q=${encodeURIComponent(report.host)}`} className="btn accent sm">
                  Full AI teardown <span className="arrow">→</span>
                </Link>
              </div>
            </div>

            <div className="grid c3">
              <div className="card tint" style={{ padding: 14 }}>
                <div className="kicker">Detected technologies</div>
                <div className="num" style={{ fontSize: "1.6rem", fontWeight: 650, marginTop: 4 }}>{report.tech.length}</div>
                <div className="tiny muted">Across headers, HTML, scripts, cookies &amp; DNS</div>
              </div>
              <div className="card tint" style={{ padding: 14 }}>
                <div className="kicker">Surface clone hint</div>
                <div className={`num d${report.cloneHint.score}`} style={{ fontSize: "1.6rem", fontWeight: 650, marginTop: 4, color: "var(--dcol)" }}>
                  {report.cloneHint.score}/4 · {report.cloneHint.label}
                </div>
                <div className="tiny muted">Capped at 4; backend is not visible externally</div>
              </div>
              <div className="card tint" style={{ padding: 14 }}>
                <div className="kicker">Security headers</div>
                <div className="num" style={{ fontSize: "1.6rem", fontWeight: 650, marginTop: 4 }}>
                  Grade {report.security.grade} <span className="small muted">({report.security.score}/100)</span>
                </div>
                <div className="tiny muted">security.txt: {report.securityTxt ? "present" : "not found"}</div>
              </div>
            </div>
          </div>

          <div className="grid c2">
            <div className="card">
              <div className="kicker" style={{ marginBottom: 12 }}>Detected stack ({report.tech.length})</div>
              {report.tech.length === 0 ? (
                <p className="small muted">No known client or DNS signatures matched on the public homepage.</p>
              ) : (
                <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
                  {report.tech.map((t) => (
                    <div key={t.name}>
                      <div className="row between small">
                        <span><strong style={{ color: "var(--ink)" }}>{t.name}</strong> <span className="muted">· {t.category}</span></span>
                        <span className="tiny mono muted">{t.confidence}% ({t.evidence})</span>
                      </div>
                      <div className="meter" style={{ marginTop: 4 }}>
                        <span style={{ width: `${t.confidence}%`, background: "var(--teal)" }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="stack" style={{ "--gap": "16px" } as React.CSSProperties}>
              <div className="card">
                <div className="kicker" style={{ marginBottom: 10 }}>Security headers checklist</div>
                <div className="stack" style={{ "--gap": "6px" } as React.CSSProperties}>
                  {report.security.checks.map((c) => (
                    <div key={c.name} className="row between small">
                      <span><strong style={{ color: "var(--ink)" }}>{c.name}</strong> <span className="tiny muted">— {c.note}</span></span>
                      <span className={`tag ${c.present ? "observed" : "inferred"}`}>{c.present ? "present" : "missing"}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <div className="kicker" style={{ marginBottom: 10 }}>Clone hint rationale &amp; DNS</div>
                <ul className="small" style={{ margin: "0 0 12px 18px", padding: 0, color: "var(--ink-2)" }}>
                  {report.cloneHint.rationale.map((r) => <li key={r}>{r}</li>)}
                </ul>
                {(report.dns.ns.length > 0 || report.dns.mx.length > 0) && (
                  <div className="tiny mono muted">
                    {report.dns.ns.length > 0 && <div>NS: {report.dns.ns.slice(0, 3).join(", ")}</div>}
                    {report.dns.mx.length > 0 && <div>MX: {report.dns.mx.slice(0, 3).join(", ")}</div>}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
