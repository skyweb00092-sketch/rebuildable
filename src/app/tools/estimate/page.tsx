import type { Metadata } from "next";
import Link from "next/link";
import { calibration, getTeardown, listSummaries } from "@/lib/repo";
import { EstimateCalculator } from "@/components/EstimateCalculator";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Interactive build estimate calculator",
  description: "Model calendar time, person-days, and engineering cost to rebuild any cataloged product for your team size, AI workflow, and selected modules.",
};

export default async function EstimateToolPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const sp = await searchParams;
  const items = await listSummaries();
  const slug = sp.app && items.some((i) => i.slug === sp.app) ? sp.app : items[0]?.slug;
  const [teardown, cal] = await Promise.all([slug ? getTeardown(slug) : null, slug ? calibration(slug) : Promise.resolve({ n: 0, ratio: null, label: "" })]);

  return (
    <section className="section">
      <div className="container">
        <Kicker accent>Free tool</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Estimate calculator</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 20 }}>
          Pick a product, toggle the modules you actually need, dial in your team size and AI workflow, and export an <code>AGENTS.md</code> plan.
        </p>

        <div className="row" style={{ gap: 6, marginBottom: 24 }}>
          {items.map((i) => (
            <Link
              key={i.slug}
              href={`/tools/estimate?app=${i.slug}`}
              className={`chip ${i.slug === slug ? "on" : ""}`}
            >
              {i.name} ({i.score}/5)
            </Link>
          ))}
        </div>

        {teardown && <EstimateCalculator key={teardown.slug} teardown={teardown} calibrationRatio={cal.ratio} calibrationCount={cal.n} />}
      </div>
    </section>
  );
}
