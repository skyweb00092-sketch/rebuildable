"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

export function WatchButton({ slug }: { slug: string }) {
  const [watching, setWatching] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/watchlist")
      .then((r) => r.json())
      .then((d) => setWatching(Array.isArray(d.slugs) && d.slugs.includes(slug)))
      .catch(() => {});
  }, [slug]);

  const toggle = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const d = await res.json();
      if (typeof d.watching === "boolean") setWatching(d.watching);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={`btn sm ${watching ? "accent" : "ghost"}`} onClick={toggle} disabled={busy}>
      {watching ? "★ Watching" : "☆ Watch changes"}
    </button>
  );
}

export function RefreshButton({ domain }: { domain: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/v1/teardowns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: domain }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed to start refresh");
      router.push(`/generate?job=${encodeURIComponent(d.jobId)}&q=${encodeURIComponent(domain)}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
      setBusy(false);
    }
  };

  return (
    <span className="row" style={{ gap: 6 }}>
      <button type="button" className="btn ghost sm" onClick={run} disabled={busy}>
        {busy ? <><span className="spinner" /> Starting…</> : "↻ Re-research live"}
      </button>
      {err && <span className="tiny" style={{ color: "var(--d5)" }}>{err}</span>}
    </span>
  );
}

export function KickoffBox({ slug, prompt, agentsMd }: { slug: string; prompt: string; agentsMd: string }) {
  const [tab, setTab] = useState<"prompt" | "agents">("prompt");
  const activeText = tab === "prompt" ? prompt : agentsMd;

  return (
    <div className="card">
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="chip" aria-pressed={tab === "prompt"} onClick={() => setTab("prompt")}>
            Kickoff prompt
          </button>
          <button type="button" className="chip" aria-pressed={tab === "agents"} onClick={() => setTab("agents")}>
            AGENTS.md / CLAUDE.md
          </button>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <CopyButton text={activeText} label="Copy" />
          <a href={`/api/v1/teardowns/${slug}/agents-md`} className="btn sm">Download AGENTS.md</a>
        </div>
      </div>
      <pre className="codeblock" style={{ maxHeight: 360, overflowY: "auto" }}>{activeText}</pre>
    </div>
  );
}
