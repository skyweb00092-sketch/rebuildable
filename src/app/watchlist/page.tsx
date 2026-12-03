import type { Metadata } from "next";
import Link from "next/link";
import { listSummaries } from "@/lib/repo";
import { WatchlistClient } from "@/components/WatchlistClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Repo watchlist & fork drift",
  description:
    "Watch open-source repositories you forked or depend on. Track license changes, commit velocity drops, bus-factor shifts, and releases over time.",
};

export default async function WatchlistPage() {
  const all = await listSummaries();
  return (
    <section className="section">
      <div className="container narrow">
        <div className="breadcrumb" style={{ marginBottom: 12 }}>
          <Link href="/">Index</Link>
          <span>/</span>
          <span>Watchlist</span>
        </div>

        <div className="row between" style={{ marginBottom: 14, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 className="h1">Repo watchlist &amp; fork drift</h1>
            <p className="lede" style={{ marginTop: 8, maxWidth: 640 }}>
              Before you fork it, know if you can sell it — and track when that changes. Watched repositories record dated snapshots across license, commercial gate, commit velocity, bus factor, and releases.
            </p>
          </div>
          <Link href="/tools/fork-readiness" className="btn ghost sm">
            Fork-readiness audit →
          </Link>
        </div>

        <WatchlistClient all={all} />
      </div>
    </section>
  );
}
