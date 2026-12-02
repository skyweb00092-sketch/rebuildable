import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listSummaries } from "@/lib/repo";
import { categorySlug } from "@/lib/site";
import { DirectoryClient } from "@/components/DirectoryClient";
import { Kicker } from "@/components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ cat: string }> }): Promise<Metadata> {
  const { cat } = await params;
  const items = await listSummaries();
  const match = items.find((i) => categorySlug(i.category) === cat);
  if (!match) return { title: "Category" };
  return {
    title: `${match.category} teardowns`,
    description: `Rebuild difficulty, MVP timelines, architecture blueprints, and open-source alternatives for ${match.category} software.`,
  };
}

export default async function CategoryPage({ params }: { params: Promise<{ cat: string }> }) {
  const { cat } = await params;
  const items = await listSummaries();
  const filtered = items.filter((i) => categorySlug(i.category) === cat);
  if (!filtered.length) notFound();
  const name = filtered[0].category;

  return (
    <section className="section">
      <div className="container">
        <div className="breadcrumbs" style={{ marginBottom: 12 }}>
          <Link href="/">Directory</Link>
          <span>/</span>
          <span style={{ color: "var(--ink)" }}>{name}</span>
        </div>
        <Kicker accent>Category</Kicker>
        <h1 className="h1" style={{ marginTop: 6, marginBottom: 22 }}>{name} teardowns ({filtered.length})</h1>
        <DirectoryClient items={filtered} initialCategory={name} />
      </div>
    </section>
  );
}
