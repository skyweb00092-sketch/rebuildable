"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { IndexRow } from "@/lib/index-row";
import { fmtRange } from "@/lib/scoring";
import { APPROACH_LABEL } from "@/lib/site";
import { DScore, Fingerprint, MonoLogo } from "./ui";

type SortKey = "popular" | "hardest" | "easiest" | "portable" | "name";

/**
 * Operate-mode engineering index:
 * - Press `/` to jump straight to search, `Esc` to clear.
 * - Every row carries its 7-bar complexity fingerprint for instant visual scanning.
 * - Click any two checkboxes to compare side by side via the floating dock.
 */
export function DirectoryClient({
  items,
  initialCategory = "All",
  initialSort = "hardest",
  initialQuery = "",
}: {
  items: IndexRow[];
  initialCategory?: string;
  initialSort?: SortKey;
  initialQuery?: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState<SortKey>(initialSort);
  const [pinned, setPinned] = useState<string[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === "Escape" && document.activeElement === inputRef.current) {
        setQuery("");
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
        i.verdict.toLowerCase().includes(q) ||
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

  const togglePin = (slug: string) => {
    setPinned((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= 2) return [prev[1], slug];
      return [...prev, slug];
    });
  };

  const bySlug = useMemo(() => new Map(items.map((i) => [i.slug, i])), [items]);

  return (
    <div className="stack" style={{ "--gap": "16px" } as React.CSSProperties}>
      {/* Single clean toolbar row */}
      <div className="row between" style={{ gap: 12 }}>
        <div style={{ flex: "1 1 280px", maxWidth: 440, position: "relative" }}>
          <input
            ref={inputRef}
            type="search"
            className="input"
            style={{ paddingRight: 36 }}
            placeholder="Filter by product, domain, verdict, or OSS alternative…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter teardowns"
          />
          <kbd className="kbd" style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}>/</kbd>
        </div>

        <div className="row" style={{ gap: 10 }}>
          <span className="tiny faint num">{filtered.length} of {items.length}</span>
          <select
            className="select"
            style={{ width: "auto" }}
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label="Sort teardowns"
          >
            <option value="hardest">Hardest first</option>
            <option value="easiest">Easiest first</option>
            <option value="portable">Most portable</option>
            <option value="popular">Most viewed</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      </div>

      {/* Scrollable category strip */}
      <div className="row" style={{ gap: 6, flexWrap: "nowrap", overflowX: "auto", paddingBottom: 2 }} role="group" aria-label="Category filter">
        {categories.map((cat) => (
          <button key={cat} type="button" className="chip" aria-pressed={category === cat} onClick={() => setCategory(cat)}>
            {cat}
          </button>
        ))}
      </div>

      {/* Specification index table — scannable, hairline-ruled, zero boxy card soup */}
      {filtered.length === 0 ? (
        <div className="empty" style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
          <p style={{ color: "var(--ink)", fontWeight: 500, marginBottom: 6 }}>No indexed teardown matches “{query}”</p>
          <p className="small muted" style={{ marginBottom: 16 }}>
            Run the live engine to inspect its public pages, headers, and DNS and synthesize a cited teardown.
          </p>
          <Link href={`/generate?q=${encodeURIComponent(query)}`} className="btn accent sm">
            Analyze “{query}” live →
          </Link>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 32 }} aria-label="Pin to compare" />
                <th>Product</th>
                <th title="7 engineering dimensions: Data, Integrations, Real-time, Compliance, Domain, Frontend, Infra">7-axis profile</th>
                <th>Difficulty</th>
                <th>MVP (1 dev + AI)</th>
                <th>Verdict</th>
                <th style={{ textAlign: "right" }}>Portability</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const isPinned = pinned.includes(item.slug);
                return (
                  <tr key={item.slug}>
                    <td>
                      <input
                        type="checkbox"
                        checked={isPinned}
                        onChange={() => togglePin(item.slug)}
                        aria-label={`Select ${item.name} to compare`}
                        title="Select 2 apps to compare side by side"
                        style={{ cursor: "pointer", accentColor: "var(--accent)" }}
                      />
                    </td>
                    <td>
                      <Link href={`/${item.slug}`} className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
                        <MonoLogo name={item.name} size={30} />
                        <span style={{ minWidth: 0 }}>
                          <strong style={{ display: "block" }}>{item.name}</strong>
                          <span className="tiny faint">
                            {item.category} · <span className="mono">{item.domain}</span>
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td>
                      <Fingerprint scores={item.dims} />
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <DScore score={item.score} />
                      <span className="tiny faint" style={{ marginLeft: 6 }}>{item.label}</span>
                    </td>
                    <td className="num small" style={{ whiteSpace: "nowrap", color: "var(--ink)" }}>
                      {fmtRange(item.mvpDays, "d")}
                    </td>
                    <td style={{ maxWidth: 320 }}>
                      <Link href={`/${item.slug}`} style={{ display: "block", color: "var(--ink-2)" }}>
                        <span style={{ color: "var(--ink)" }}>{item.verdict}</span>
                        <span className="tiny faint" style={{ display: "block" }}>{APPROACH_LABEL[item.approach]}</span>
                      </Link>
                    </td>
                    <td className="num small" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {item.lockInScore !== null ? `${item.lockInScore}/10` : <span className="faint">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Floating Compare Dock when 1–2 apps are checked */}
      {pinned.length > 0 && (
        <div className="compare-dock" role="region" aria-label="Compare selection">
          <span className="small">
            {pinned.length === 1
              ? `Selected ${bySlug.get(pinned[0])?.name} — pick one more to compare`
              : `${bySlug.get(pinned[0])?.name} vs ${bySlug.get(pinned[1])?.name}`}
          </span>
          {pinned.length === 2 && (
            <button
              type="button"
              className="btn accent sm"
              onClick={() => router.push(`/compare/${pinned[0]}-vs-${pinned[1]}`)}
            >
              Compare →
            </button>
          )}
          <button type="button" className="btn ghost sm" onClick={() => setPinned([])}>
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
