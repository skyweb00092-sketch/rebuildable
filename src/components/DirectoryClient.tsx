"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { TeardownSummary } from "@/lib/schema";
import { fmtRange } from "@/lib/scoring";
import { APPROACH_LABEL } from "@/lib/site";
import { DBar, DScore, MonoLogo } from "./ui";

type SortKey = "popular" | "easiest" | "hardest" | "portable" | "name";

export function DirectoryClient({
  items,
  initialCategory = "All",
  initialSort = "popular",
  initialQuery = "",
}: {
  items: TeardownSummary[];
  initialCategory?: string;
  initialSort?: SortKey;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState<SortKey>(initialSort);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
    return ["All", ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)];
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = items.filter((i) => {
      if (category !== "All" && i.category !== category) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.domain.toLowerCase().includes(q) ||
        i.tagline.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.hardest.toLowerCase().includes(q) ||
        i.alternatives.some((a) => a.toLowerCase().includes(q))
      );
    });
    list = [...list];
    if (sort === "easiest") list.sort((a, b) => a.score - b.score || a.mvpDays[0] - b.mvpDays[0]);
    else if (sort === "hardest") list.sort((a, b) => b.score - a.score || b.mvpDays[1] - a.mvpDays[1]);
    else if (sort === "portable") list.sort((a, b) => (b.lockInScore ?? -1) - (a.lockInScore ?? -1));
    else if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => b.views - a.views);
    return list;
  }, [items, query, category, sort]);

  return (
    <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <div className="row between" style={{ gap: 12 }}>
        <div style={{ flex: "1 1 300px", maxWidth: 460 }}>
          <input
            type="search"
            className="input"
            placeholder="Filter by app, domain, category, or OSS alternative…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter teardowns"
          />
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="small muted num">{filtered.length} of {items.length}</span>
          <select
            className="select"
            style={{ width: "auto", height: 42 }}
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label="Sort teardowns"
          >
            <option value="popular">Most viewed</option>
            <option value="easiest">Easiest first</option>
            <option value="hardest">Hardest first</option>
            <option value="portable">Most portable</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      </div>

      <div className="row" style={{ gap: 6 }} role="group" aria-label="Category filter">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            className="chip"
            aria-pressed={category === cat}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card empty">
          <p style={{ color: "var(--ink)", fontWeight: 600, marginBottom: 6 }}>No teardown for “{query}” yet</p>
          <p className="small muted" style={{ marginBottom: 16 }}>
            Run our live engine to fetch its public pages, detect its stack, and synthesize a cited teardown right now.
          </p>
          <Link href={`/generate?q=${encodeURIComponent(query)}`} className="btn accent">
            Generate teardown for “{query}” <span className="arrow">→</span>
          </Link>
        </div>
      ) : (
        <div className="grid c3" style={{ "--gap": "16px" } as React.CSSProperties}>
          {filtered.map((item) => (
            <Link key={item.slug} href={`/${item.slug}`} className="card card-link" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="row between" style={{ alignItems: "flex-start", gap: 12 }}>
                <div className="row" style={{ gap: 11, minWidth: 0, flex: 1 }}>
                  <MonoLogo name={item.name} size={40} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 650, fontSize: "1.02rem", color: "var(--ink)" }}>{item.name}</div>
                    <div className="tiny muted mono">{item.domain}</div>
                  </div>
                </div>
                <div style={{ textAlign: "right", flex: "none" }}>
                  <DScore score={item.score} size="1.08rem" />
                  <div style={{ marginTop: 4 }}><DBar score={item.score} /></div>
                </div>
              </div>

              <p className="small" style={{ color: "var(--ink-2)", margin: 0, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                {item.tagline}
              </p>

              <div className="row" style={{ gap: 6 }}>
                <span className="tag">{item.category}</span>
                <span className="tag accent">{APPROACH_LABEL[item.approach] || item.approach}</span>
                {item.lockInScore !== null && <span className="tag">Portability {item.lockInScore}/10</span>}
              </div>

              <div style={{ marginTop: "auto", paddingTop: 12, borderTop: "1px solid var(--rule)" }} className="row between tiny">
                <span className="muted">MVP <strong className="num" style={{ color: "var(--ink)" }}>{fmtRange(item.mvpDays)}</strong></span>
                <span className="muted" style={{ maxWidth: "56%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item.verdict}>
                  {item.verdict}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
