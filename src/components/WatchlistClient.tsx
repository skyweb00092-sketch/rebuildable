"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { TeardownSummary } from "@/lib/schema";
import type { Change } from "@/lib/diff";
import { fmtDate } from "@/lib/site";
import { DScore, MonoLogo } from "./ui";

type ChangeEntry = { slug: string; name: string; version: number; reason: string | null; createdAt: string; changes: Change[] };

export function WatchlistClient({ all }: { all: TeardownSummary[] }) {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [changes, setChanges] = useState<ChangeEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/watchlist");
      const d = await r.json();
      setSlugs(d.slugs || []);
      setChanges(d.changes || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = async (slug: string) => {
    const r = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug }),
    });
    const d = await r.json();
    setSlugs(d.slugs || []);
    load();
  };

  const bySlug = new Map(all.map((a) => [a.slug, a]));
  const watched = slugs.map((s) => bySlug.get(s)).filter((x): x is TeardownSummary => Boolean(x));

  if (loading) return <div className="card small muted">Loading your watchlist…</div>;

  return (
    <div className="stack" style={{ "--gap": "24px" } as React.CSSProperties}>
      {watched.length === 0 ? (
        <div className="card empty">
          <p style={{ color: "var(--ink)", fontWeight: 600, marginBottom: 6 }}>Your watchlist is empty</p>
          <p className="small muted" style={{ marginBottom: 16 }}>
            Watch any product to track difficulty shifts, new stack signals, and portability changes over time.
          </p>
          <div className="row" style={{ justifyContent: "center", gap: 6 }}>
            {all.slice(0, 6).map((item) => (
              <button key={item.slug} type="button" className="chip" onClick={() => toggle(item.slug)}>
                + Watch {item.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid c2">
          {watched.map((item) => (
            <div key={item.slug} className="card row between" style={{ gap: 12 }}>
              <Link href={`/${item.slug}`} className="row" style={{ gap: 10 }}>
                <MonoLogo name={item.name} size={34} />
                <div>
                  <strong style={{ color: "var(--ink)" }}>{item.name}</strong>
                  <div className="tiny muted">{item.category} · <DScore score={item.score} /></div>
                </div>
              </Link>
              <div className="row" style={{ gap: 6 }}>
                <Link href={`/generate?q=${encodeURIComponent(item.domain)}`} className="btn ghost sm">Re-check</Link>
                <button type="button" className="btn ghost sm" onClick={() => toggle(item.slug)}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {changes.length > 0 && (
        <div>
          <div className="kicker" style={{ marginBottom: 10 }}>Recent updates on watched products</div>
          <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
            {changes.map((c, idx) => (
              <div key={`${c.slug}-${c.version}-${idx}`} className="card">
                <div className="row between">
                  <span>
                    <Link href={`/${c.slug}`} className="link"><strong>{c.name}</strong></Link>
                    <span className="tag" style={{ marginLeft: 8 }}>v{c.version}</span>
                  </span>
                  <span className="tiny mono muted">{fmtDate(c.createdAt)}</span>
                </div>
                <div className="small muted" style={{ marginTop: 4 }}>{c.reason || "Teardown updated"}</div>
                {c.changes.length > 0 && (
                  <ul className="small" style={{ margin: "8px 0 0 18px", padding: 0, color: "var(--ink-2)" }}>
                    {c.changes.map((ch, i) => <li key={i}>{ch.text}</li>)}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
