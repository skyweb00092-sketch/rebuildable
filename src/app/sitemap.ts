import type { MetadataRoute } from "next";
import { listSummaries } from "@/lib/repo";
import { SITE, categorySlug } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const items = await listSummaries();
  const base = SITE.url;
  const staticPaths = [
    "", "/teardowns", "/generate", "/compare", "/tools/estimate", "/tools/fork-readiness", "/tools/stack-checker",
    "/lock-in", "/alternatives", "/badge", "/build-logs", "/changes", "/watchlist",
    "/evals", "/status", "/developers", "/methodology", "/pricing", "/guardrails", "/legal", "/terms", "/privacy",
  ];

  const entries: MetadataRoute.Sitemap = staticPaths.map((p) => ({
    url: `${base}${p}`,
    changeFrequency: p === "" || p === "/teardowns" ? "daily" : "monthly",
    priority: p === "" ? 1 : p === "/teardowns" ? 0.9 : 0.7,
  }));

  const cats = [...new Set(items.map((i) => i.category))];
  for (const c of cats) {
    entries.push({ url: `${base}/category/${categorySlug(c)}`, changeFrequency: "weekly", priority: 0.7 });
  }

  for (const i of items) {
    entries.push({ url: `${base}/${i.slug}`, lastModified: i.researchedAt, changeFrequency: "weekly", priority: 0.9 });
    entries.push({ url: `${base}/alternatives/${i.slug}`, lastModified: i.researchedAt, changeFrequency: "monthly", priority: 0.7 });
  }

  // Top compare pairs for programmatic SEO
  const top = items.slice(0, 8);
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      entries.push({ url: `${base}/compare/${top[i].slug}-vs-${top[j].slug}`, changeFrequency: "monthly", priority: 0.6 });
    }
  }

  return entries;
}
