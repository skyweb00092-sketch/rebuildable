import type { Metadata } from "next";
import { listIndexRows } from "@/lib/repo";
import { DirectoryClient } from "@/components/DirectoryClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All teardowns",
  description: "Search and filter every software teardown by difficulty, category, MVP timeline, and data portability.",
};

export default async function TeardownsPage({ searchParams }: { searchParams: Promise<{ sort?: string; q?: string; category?: string }> }) {
  const sp = await searchParams;
  const items = await listIndexRows();
  const sort = (["popular", "easiest", "hardest", "portable", "name"].includes(sp.sort || "") ? sp.sort : "hardest") as
    | "popular"
    | "easiest"
    | "hardest"
    | "portable"
    | "name";

  return (
    <section className="section">
      <div className="container">
        <div className="section-head">
          <h1 className="h1">All teardowns ({items.length})</h1>
          <span className="tiny faint">Select any two rows to compare</span>
        </div>
        <DirectoryClient items={items} initialSort={sort} initialQuery={sp.q || ""} initialCategory={sp.category || "All"} />
      </div>
    </section>
  );
}
