import type { Metadata } from "next";
import Link from "next/link";
import { getTelemetrySnapshot } from "@/lib/telemetry";
import { fmtDate } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "System status & pipeline telemetry",
  description: "Live Rebuildable observability: database connectivity, per-stage p50/p95 latency, job reliability, scheduled re-crawls, and recent version diffs.",
};

export default async function StatusPage() {
  const snap = await getTelemetrySnapshot();

  return (
    <section className="section">
      <div className="container">
        <div className="row between" style={{ marginBottom: 18 }}>
          <div>
            <h1 className="h1">System status &amp; telemetry</h1>
            <p className="lede" style={{ marginTop: 8 }}>
              Live pipeline observability from libSQL: per-stage latency percentiles, retry reliability, cache footprint, and scheduled re-crawl diffs.
            </p>
          </div>
          <Link href="/api/v1/telemetry" className="btn ghost sm">Raw JSON →</Link>
        </div>

        {/* Hairline 3-column summary strip */}
        <div className="stat-strip" style={{ marginBottom: 32 }}>
          <div className="stat-cell">
            <div className="tiny faint">Database &amp; catalog</div>
            <div className="num" style={{ fontSize: "1.65rem", fontWeight: 500, marginTop: 4 }}>
              {snap.counts.teardowns} teardowns
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              {snap.dbMode} · {snap.counts.versions} versions · {snap.counts.cachedChecks} cached checks
            </div>
          </div>

          <div className="stat-cell">
            <div className="tiny faint">Research engine</div>
            <div className="num" style={{ fontSize: "1.65rem", fontWeight: 500, marginTop: 4 }}>
              {snap.provider}
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              model: <span className="mono">{snap.model}</span>
            </div>
          </div>

          <div className="stat-cell">
            <div className="tiny faint">Pipeline reliability</div>
            <div className="num" style={{ fontSize: "1.65rem", fontWeight: 500, marginTop: 4 }}>
              {snap.counts.jobSuccessRatePct !== null ? `${snap.counts.jobSuccessRatePct}%` : "Ready"}
            </div>
            <div className="tiny faint" style={{ marginTop: 2 }}>
              {snap.counts.jobsDone} succeeded · {snap.counts.jobsErrored} failed · {snap.counts.buildLogs} build logs
            </div>
          </div>
        </div>

        <div className="stack" style={{ "--gap": "36px" } as React.CSSProperties}>
          {/* Stage latency percentiles */}
          <div>
            <div className="section-head">
              <h2 className="h2">Pipeline stage latency</h2>
              <span className="tiny faint">Measured across live jobs (p50 / p95 ms)</span>
            </div>
            {snap.stages.length === 0 ? (
              <p className="small faint" style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
                No live generation jobs recorded on this instance yet.{" "}
                <Link href="/generate" className="link">Run a live teardown →</Link> to populate stage timings.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Runs</th>
                      <th>Success</th>
                      <th>p50</th>
                      <th>p95</th>
                      <th style={{ textAlign: "right" }}>Tokens / Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snap.stages.map((s) => (
                      <tr key={s.stage}>
                        <td className="mono"><strong>{s.stage}</strong></td>
                        <td className="num">{s.runs}</td>
                        <td className="num">{s.successRatePct}%</td>
                        <td className="num">{s.p50Ms} ms</td>
                        <td className="num">{s.p95Ms} ms</td>
                        <td className="num tiny" style={{ textAlign: "right" }}>
                          {s.totalTokens > 0 ? `${s.totalTokens.toLocaleString()} tok · $${s.totalCostUsd.toFixed(4)}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent jobs & Cron runs */}
          <div className="grid c2" style={{ "--gap": "28px", alignItems: "start" } as React.CSSProperties}>
            <div>
              <div className="section-head">
                <h2 className="h2">Recent jobs</h2>
                <Link href="/generate" className="tiny link">New job →</Link>
              </div>
              {snap.recentJobs.length === 0 ? (
                <p className="small faint" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>No jobs run yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Job</th>
                        <th>Status</th>
                        <th>Attempts</th>
                        <th style={{ textAlign: "right" }}>Updated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snap.recentJobs.map((j) => (
                        <tr key={j.id}>
                          <td>
                            {j.status === "done" && j.slug ? (
                              <Link href={`/${j.slug}`} className="link"><strong>{j.slug}</strong></Link>
                            ) : (
                              <span className="mono tiny faint">#{j.id.slice(0, 8)}</span>
                            )}
                            {j.mode && <span className="tiny faint" style={{ marginLeft: 6 }}>{j.mode}</span>}
                          </td>
                          <td><span className={`tag ${j.status === "done" ? "observed" : j.status === "error" ? "accent" : ""}`}>{j.status}</span></td>
                          <td className="num">{j.attempts}</td>
                          <td className="tiny mono faint" style={{ textAlign: "right" }}>{fmtDate(j.updatedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <div className="section-head">
                <h2 className="h2">Scheduled re-crawls</h2>
                <span className="tiny mono faint">/api/cron/recrawl</span>
              </div>
              {snap.cronRuns.length === 0 ? (
                <p className="small faint" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                  Configured for weekly execution via <code>vercel.json</code>. Call <code>GET /api/cron/recrawl?dry=1</code> to preview targets.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Run</th>
                        <th>Summary</th>
                        <th style={{ textAlign: "right" }}>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snap.cronRuns.map((cr) => (
                        <tr key={cr.id}>
                          <td className="mono tiny">{cr.kind} ({cr.updated}/{cr.checked})</td>
                          <td className="small">{cr.summary || "—"}</td>
                          <td className="tiny mono faint" style={{ textAlign: "right" }}>{fmtDate(cr.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Recent version diffs */}
          <div>
            <div className="section-head">
              <h2 className="h2">Recent version diffs</h2>
              <Link href="/changes" className="tiny link">Full changelog →</Link>
            </div>
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {snap.recentDiffs.map((d, idx) => (
                    <tr key={`${d.slug}-${d.version}-${idx}`}>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <Link href={`/${d.slug}`} className="link"><strong>{d.name}</strong></Link>
                        <span className="tiny mono faint" style={{ marginLeft: 8 }}>v{d.version}</span>
                      </td>
                      <td className="small">{d.reason || "Updated"}</td>
                      <td className="tiny faint">
                        {d.changes.length > 0 ? d.changes.slice(0, 2).map((c) => c.text).join(" · ") : "Initial snapshot"}
                      </td>
                      <td className="tiny mono faint" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{fmtDate(d.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
