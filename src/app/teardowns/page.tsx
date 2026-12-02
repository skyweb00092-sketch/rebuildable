import type { Metadata } from "next";
import { listSummaries } from "@/lib/repo";
import { DirectoryClient } from "@/components/DirectoryClient";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All teardowns",
  description: "Search and filter every software teardown by difficulty, category, MVP timeline, and data portability.",
};

export default async function TeardownsPage({ searchParams }: { searchParams: Promise<{ sort?: string; q?: string; category?: string }> }) {
  const sp = await searchParams;
  const items = await listSummaries();
  const sort = (["popular", "easiest", "hardest", "portable", "name"].includes(sp.sort || "") ? sp.sort : "popular") as
    | "popular"
    | "easiest"
    | "hardest"
    | "portable"
    | "name";

  return (
    <section className="section">
      <div className="container">
        <Kicker accent>Directory</Kicker>
        <h1 className="h1" style={{ marginTop: 6, marginBottom: 22 }}>All software teardowns ({items.length})</h1>
        <DirectoryClient items={items} initialSort={sort} initialQuery={sp.q || ""} initialCategory={sp.category || "All"} />
      </div>
    </section>
  );
}
