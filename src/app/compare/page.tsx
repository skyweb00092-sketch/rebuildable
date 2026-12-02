import type { Metadata } from "next";
import Link from "next/link";
import { listSummaries } from "@/lib/repo";
import { ComparePicker } from "@/components/ComparePicker";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Compare software teardowns",
  description: "Compare any two software products side by side across all 7 engineering dimensions, MVP timelines, bottlenecks, and portability.",
};

export default async function CompareIndexPage() {
  const items = await listSummaries();
  const pairs: [typeof items[0], typeof items[0]][] = [];
  for (let i = 0; i < Math.min(items.length, 6); i++) {
    for (let j = i + 1; j < Math.min(items.length, 6); j++) {
      pairs.push([items[i], items[j]]);
    }
  }

  return (
    <section className="section">
      <div className="container narrow">
        <Kicker accent>Side-by-side</Kicker>
        <h1 className="h1" style={{ marginTop: 8 }}>Compare any two products</h1>
        <p className="lede" style={{ marginTop: 10, marginBottom: 22 }}>
          Overlay two teardowns on a 7-dimension radar chart to see where one is deceptively harder, slower to MVP, or more locked in than the other.
        </p>

        <ComparePicker items={items.map((i) => ({ slug: i.slug, name: i.name }))} />

        {pairs.length > 0 && (
          <div style={{ marginTop: 32 }}>
            <Kicker>Popular comparisons</Kicker>
            <div className="grid c2" style={{ marginTop: 12 }}>
              {pairs.slice(0, 10).map(([a, b]) => (
                <Link key={`${a.slug}-${b.slug}`} href={`/compare/${a.slug}-vs-${b.slug}`} className="card card-link row between">
                  <span><strong>{a.name}</strong> <span className="muted">vs</span> <strong>{b.name}</strong></span>
                  <span className="tiny mono muted">{a.score}/5 vs {b.score}/5 →</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
