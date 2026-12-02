"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function BuildLogForm({ products, defaultSlug = "" }: { products: { slug: string; name: string }[]; defaultSlug?: string }) {
  const router = useRouter();
  const [slug, setSlug] = useState(defaultSlug || products[0]?.slug || "");
  const [author, setAuthor] = useState("");
  const [tier, setTier] = useState<"core" | "mvp" | "parity">("mvp");
  const [teamSize, setTeamSize] = useState(1);
  const [daysActual, setDaysActual] = useState(14);
  const [stack, setStack] = useState("");
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/build-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, author, tier, teamSize, daysActual, stack, link, notes }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not submit log");
      setMsg({ ok: true, text: "Build log recorded! Calibration updated." });
      setAuthor("");
      setNotes("");
      setLink("");
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card">
      <div className="kicker accent">Calibrate the directory</div>
      <h3 className="h2" style={{ marginTop: 4, marginBottom: 14 }}>Log what you actually built</h3>
      <div className="grid c2" style={{ "--gap": "12px" } as React.CSSProperties}>
        <div className="field">
          <label className="label" htmlFor="bl-slug">Product modeled</label>
          <select id="bl-slug" className="select" value={slug} onChange={(e) => setSlug(e.target.value)}>
            {products.map((p) => (
              <option key={p.slug} value={p.slug}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="bl-author">Your name or handle</label>
          <input id="bl-author" className="input" required placeholder="e.g. @maya or Acme Eng" value={author} onChange={(e) => setAuthor(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="bl-tier">Scope shipped</label>
          <select id="bl-tier" className="select" value={tier} onChange={(e) => setTier(e.target.value as "core" | "mvp" | "parity")}>
            <option value="core">Core working version</option>
            <option value="mvp">Full MVP</option>
            <option value="parity">Near-parity</option>
          </select>
        </div>
        <div className="grid c2" style={{ "--gap": "10px" } as React.CSSProperties}>
          <div className="field">
            <label className="label" htmlFor="bl-team">Developers</label>
            <input id="bl-team" className="input" type="number" min={1} max={50} required value={teamSize} onChange={(e) => setTeamSize(Number(e.target.value))} />
          </div>
          <div className="field">
            <label className="label" htmlFor="bl-days">Calendar days</label>
            <input id="bl-days" className="input" type="number" min={0.5} max={1500} step={0.5} required value={daysActual} onChange={(e) => setDaysActual(Number(e.target.value))} />
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="bl-stack">Stack used (optional)</label>
          <input id="bl-stack" className="input" placeholder="Next.js, Postgres, Yjs, Claude Code…" value={stack} onChange={(e) => setStack(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="bl-link">Repo or launch link (optional)</label>
          <input id="bl-link" className="input" type="url" placeholder="https://github.com/…" value={link} onChange={(e) => setLink(e.target.value)} />
        </div>
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <label className="label" htmlFor="bl-notes">What was harder or easier than expected?</label>
        <textarea id="bl-notes" className="textarea" placeholder="Share one honest lesson for the next builder…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="row between" style={{ marginTop: 14 }}>
        <span className="tiny muted">We compare person-days (days × devs) against our midpoint estimate.</span>
        <button type="submit" className="btn accent" disabled={busy}>
          {busy ? "Saving…" : "Submit build log"}
        </button>
      </div>
      {msg && (
        <div className={`callout ${msg.ok ? "accent" : ""}`} style={{ marginTop: 12 }}>
          {msg.text}
        </div>
      )}
    </form>
  );
}
