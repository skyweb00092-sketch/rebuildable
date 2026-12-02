"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ComparePicker({ items, initialA, initialB }: { items: { slug: string; name: string }[]; initialA?: string; initialB?: string }) {
  const router = useRouter();
  const [a, setA] = useState(initialA || items[0]?.slug || "");
  const [b, setB] = useState(initialB || items[1]?.slug || items[0]?.slug || "");

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    if (!a || !b || a === b) return;
    router.push(`/compare/${a}-vs-${b}`);
  };

  return (
    <form onSubmit={go} className="card row" style={{ gap: 12, padding: 18 }}>
      <select className="select" style={{ flex: "1 1 180px" }} value={a} onChange={(e) => setA(e.target.value)} aria-label="First product">
        {items.map((i) => <option key={i.slug} value={i.slug}>{i.name}</option>)}
      </select>
      <span className="kicker">VS</span>
      <select className="select" style={{ flex: "1 1 180px" }} value={b} onChange={(e) => setB(e.target.value)} aria-label="Second product">
        {items.map((i) => <option key={i.slug} value={i.slug}>{i.name}</option>)}
      </select>
      <button type="submit" className="btn accent" disabled={!a || !b || a === b}>
        Compare <span className="arrow">→</span>
      </button>
    </form>
  );
}
