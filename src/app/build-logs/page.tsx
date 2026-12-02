import type { Metadata } from "next";
import Link from "next/link";
import { calibration, listBuildLogs, listSummaries } from "@/lib/repo";
import { fmtDate } from "@/lib/site";
import { BuildLogForm } from "@/components/BuildLogForm";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community build logs & estimate calibration",
  description: "Real builders share how many days their rebuild actually took versus Rebuildable's estimates.",
};

export default async function BuildLogsPage() {
  const [logs, cal, summaries] = await Promise.all([listBuildLogs(), calibration(), listSummaries()]);
  const nameBySlug = new Map(summaries.map((s) => [s.slug, s.name]));

  return (
    <section className="section">
      <div className="container">
        <Kicker accent>Community calibration</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Build logs: estimates vs reality</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          Estimates only become trustworthy when tested against real projects. Log what you shipped to calibrate future builders&apos; timelines.
        </p>

        <div className="grid c3" style={{ marginBottom: 28 }}>
          <div className="card tint">
            <div className="kicker">Submitted builds</div>
            <div className="num" style={{ fontSize: "1.8rem", fontWeight: 650, marginTop: 4 }}>{cal.n}</div>
          </div>
          <div className="card tint">
            <div className="kicker">Median actual / estimate</div>
            <div className="num" style={{ fontSize: "1.8rem", fontWeight: 650, marginTop: 4, color: "var(--accent-ink)" }}>
              {cal.ratio !== null ? `${cal.ratio}×` : "—"}
            </div>
          </div>
          <div className="card tint">
            <div className="kicker">Calibration reading</div>
            <div className="small" style={{ fontWeight: 600, marginTop: 8 }}>{cal.label}</div>
          </div>
        </div>

        <div className="grid c2" style={{ alignItems: "start", "--gap": "24px" } as React.CSSProperties}>
          <div className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <div className="kicker">Recent logs</div>
            {logs.length === 0 ? (
              <div className="card empty">
                <p className="small muted">No community build logs yet. Be the first to calibrate the directory →</p>
              </div>
            ) : (
              logs.map((l) => {
                const personDays = l.daysActual * l.teamSize;
                const ratio = Math.round((personDays / Math.max(1, l.estimateMid)) * 100) / 100;
                return (
                  <div key={l.id} className="card">
                    <div className="row between" style={{ marginBottom: 6 }}>
                      <div>
                        <Link href={`/${l.slug}`} className="link"><strong>{nameBySlug.get(l.slug) || l.slug}</strong></Link>
                        <span className="small muted"> · by {l.author}</span>
                      </div>
                      <span className="tag accent">{ratio}× estimate</span>
                    </div>
                    <div className="tiny mono muted">
                      {l.daysActual} calendar days × {l.teamSize} dev{l.teamSize > 1 ? "s" : ""} = {personDays} person-days ({l.tier}) · est. midpoint {Math.round(l.estimateMid)}d · {fmtDate(l.createdAt)}
                    </div>
                    {l.stack && <div className="tiny mono" style={{ marginTop: 6 }}>Stack: {l.stack}</div>}
                    {l.notes && <p className="small muted" style={{ margin: "8px 0 0" }}>{l.notes}</p>}
                    {l.link && <a href={l.link} target="_blank" rel="noopener noreferrer" className="tiny link" style={{ display: "inline-block", marginTop: 6 }}>{l.link} ↗</a>}
                  </div>
                );
              })
            )}
          </div>

          <BuildLogForm products={summaries.map((s) => ({ slug: s.slug, name: s.name }))} />
        </div>
      </div>
    </section>
  );
}
