import type { Metadata } from "next";
import Link from "next/link";
import { getTeardown, listSummaries } from "@/lib/repo";
import { Kicker, MonoLogo } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open-source alternatives directory",
  description: "Self-hostable open-source projects mapped to popular SaaS apps, including accurate licenses and what each alternative is missing.",
};

export default async function AlternativesIndexPage() {
  const summaries = await listSummaries();
  const full = (await Promise.all(summaries.map((s) => getTeardown(s.slug))))
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .filter((x) => x.alternatives.length > 0);

  return (
    <section className="section">
      <div className="container">
        <Kicker accent>Prior art</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Open-source alternatives</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          Before building from scratch, inspect what open-source teams have already solved—and where gaps remain.
        </p>

        <div className="grid c2">
          {full.map((t) => (
            <Link key={t.slug} href={`/alternatives/${t.slug}`} className="card card-link">
              <div className="row between" style={{ marginBottom: 12 }}>
                <div className="row" style={{ gap: 10 }}>
                  <MonoLogo name={t.name} size={34} />
                  <div>
                    <strong style={{ color: "var(--ink)" }}>Alternatives to {t.name}</strong>
                    <div className="tiny muted">{t.alternatives.length} open-source projects</div>
                  </div>
                </div>
                <span className="small muted">→</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {t.alternatives.map((a) => (
                  <span key={a.name} className="tag">{a.name} · {a.license.split(" ")[0]}</span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
