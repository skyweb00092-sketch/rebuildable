import type { Metadata } from "next";
import Link from "next/link";
import { listSummaries } from "@/lib/repo";
import { SITE } from "@/lib/site";
import { CopyButton } from "@/components/TeardownActions";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Embeddable difficulty badges",
  description: "Add live Rebuildable difficulty and MVP timeline SVG badges to your README, docs, or blog posts.",
};

export default async function BadgePage() {
  const items = await listSummaries();

  return (
    <section className="section">
      <div className="container narrow">
        <Kicker accent>SVG badges</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Difficulty badges for READMEs &amp; docs</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          Every teardown exposes a live SVG badge at <code>/badge/&lt;slug&gt;.svg</code>. Embed it in an open-source alternative&apos;s README or engineering RFC.
        </p>

        <div className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
          {items.map((item) => {
            const md = `[![${item.name} rebuild difficulty](${SITE.url}/badge/${item.slug}.svg)](${SITE.url}/${item.slug})`;
            return (
              <div key={item.slug} className="card row between" style={{ gap: 14 }}>
                <div className="stack" style={{ "--gap": "6px" } as React.CSSProperties}>
                  <Link href={`/${item.slug}`} style={{ fontWeight: 600 }}>{item.name}</Link>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/badge/${item.slug}.svg`} alt={`${item.name} difficulty badge`} height={22} />
                </div>
                <CopyButton text={md} label="Copy Markdown" />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
