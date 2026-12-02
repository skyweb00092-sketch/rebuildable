import type { Metadata } from "next";
import Link from "next/link";
import { listSummaries } from "@/lib/repo";
import { WatchlistClient } from "@/components/WatchlistClient";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Watchlist & change tracking",
  description: "Track your watched products and see diffs whenever a teardown is re-researched.",
};

export default async function WatchlistPage() {
  const all = await listSummaries();
  return (
    <section className="section">
      <div className="container narrow">
        <div className="row between" style={{ marginBottom: 16 }}>
          <div>
            <Kicker accent>Change tracking</Kicker>
            <h1 className="h1" style={{ marginTop: 6 }}>Your watchlist</h1>
          </div>
          <Link href="/changes" className="btn ghost sm">Global changelog →</Link>
        </div>
        <p className="lede" style={{ marginBottom: 24 }}>
          Stored per browser via an HTTP-only cookie—no account required yet. Click <strong>Re-research live</strong> on any watched product to run a fresh crawl and compute a diff.
        </p>
        <WatchlistClient all={all} />
      </div>
    </section>
  );
}
