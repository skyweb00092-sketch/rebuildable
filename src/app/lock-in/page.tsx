import type { Metadata } from "next";
import Link from "next/link";
import { getTeardown, listSummaries } from "@/lib/repo";
import { lockInLabel, lockInScore } from "@/lib/scoring";
import { DScore, Kicker, MonoLogo } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lock-in & data export portability directory",
  description: "Compare how easy it is to export your data and leave popular SaaS tools based on cited public evidence.",
};

export default async function LockInPage() {
  const summaries = await listSummaries();
  const full = (await Promise.all(summaries.map((s) => getTeardown(s.slug)))).filter((x): x is NonNullable<typeof x> => Boolean(x));

  const rows = full
    .map((t) => ({ t, score: lockInScore(t), summary: summaries.find((s) => s.slug === t.slug)! }))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  return (
    <section className="section">
      <div className="container">
        <Kicker accent>Data portability</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Lock-in &amp; data export</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          Scored 0–10 from cited public signals: data export (4 pts), public API (3 pts), open formats (2 pts), and not plan-gated (1 pt). Higher means easier to leave.
        </p>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Portability</th>
                <th>Data export</th>
                <th>Public API</th>
                <th>Open formats</th>
                <th>Plan-gated</th>
                <th>Rebuild</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ t, score, summary }) => (
                <tr key={t.slug}>
                  <td>
                    <Link href={`/${t.slug}`} className="row" style={{ gap: 9 }}>
                      <MonoLogo name={t.name} size={28} />
                      <span>
                        <strong>{t.name}</strong>
                        <span className="tiny muted" style={{ display: "block" }}>{t.category}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <strong className="num">{score !== null ? `${score}/10` : "n/a"}</strong>
                    <div className="tiny muted">{lockInLabel(score)}</div>
                  </td>
                  <td><span className={`tag ${t.lockIn.export.status === "yes" ? "observed" : t.lockIn.export.status === "partial" ? "stated" : "inferred"}`}>{t.lockIn.export.status}</span></td>
                  <td><span className={`tag ${t.lockIn.api.status === "yes" ? "observed" : t.lockIn.api.status === "partial" ? "stated" : "inferred"}`}>{t.lockIn.api.status}</span></td>
                  <td><span className={`tag ${t.lockIn.openFormats.status === "yes" ? "observed" : t.lockIn.openFormats.status === "partial" ? "stated" : "inferred"}`}>{t.lockIn.openFormats.status}</span></td>
                  <td><span className={`tag ${t.lockIn.planGated.status === "no" ? "observed" : "inferred"}`}>{t.lockIn.planGated.status}</span></td>
                  <td><DScore score={summary.score} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
