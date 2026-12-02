"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type JobEvent = { id: number; ts: string; stage: string; message: string; data: Record<string, unknown> | null };

const STAGE_LABEL: Record<string, string> = {
  resolve: "01 · Resolve",
  robots: "02 · robots.txt & DNS",
  fetch: "03 · Public crawl",
  stack: "04 · Stack detection",
  analyze: "05 · Architecture synthesis",
  ground: "06 · Citation verification",
  save: "07 · Save & diff",
  done: "Complete",
  error: "Stopped",
};

const EXAMPLES = ["linear.app", "cal.com", "resend.com", "raycast.com", "excalidraw.com", "dub.co"];

export function LiveGenerator({ initialQuery = "", initialJob = "", provider }: { initialQuery?: string; initialJob?: string; provider: string }) {
  const [input, setInput] = useState(initialQuery);
  const [jobId, setJobId] = useState(initialJob);
  const [events, setEvents] = useState<JobEvent[]>([]);
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">(initialJob ? "running" : "idle");
  const [resultSlug, setResultSlug] = useState<string | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!jobId) return;
    setStatus("running");
    setError(null);
    setEvents([]);
    const es = new EventSource(`/api/jobs/${jobId}/stream`);
    es.addEventListener("step", (e) => {
      const ev = JSON.parse((e as MessageEvent).data) as JobEvent;
      setEvents((prev) => (prev.some((p) => p.id === ev.id) ? prev : [...prev, ev]));
      if (ev.stage === "done" && ev.data && typeof ev.data.slug === "string") {
        setResultSlug(ev.data.slug);
      }
    });
    es.addEventListener("end", (e) => {
      const end = JSON.parse((e as MessageEvent).data) as { status: string; slug?: string; mode?: string; error?: string };
      setMode(end.mode ?? null);
      if (end.status === "done" && end.slug) {
        setResultSlug(end.slug);
        setStatus("done");
      } else {
        setError(end.error || "Generation failed");
        setStatus("error");
      }
      es.close();
    });
    es.onerror = () => {
      es.close();
    };
    return () => es.close();
  }, [jobId]);

  const start = async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setInput(clean);
    setError(null);
    setResultSlug(null);
    setStatus("running");
    try {
      const res = await fetch("/api/v1/teardowns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: clean }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed to start");
      setJobId(d.jobId);
      window.history.replaceState(null, "", `/generate?job=${encodeURIComponent(d.jobId)}&q=${encodeURIComponent(clean)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error starting generation");
      setStatus("error");
    }
  };

  return (
    <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          start(input);
        }}
      >
        <input
          type="text"
          placeholder="Enter any product URL or domain (e.g. resend.com, linear.app, raycast.com)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={status === "running"}
          aria-label="Product URL or domain"
        />
        <button type="submit" className="btn accent" disabled={status === "running" || !input.trim()}>
          {status === "running" ? <><span className="spinner" /> Researching…</> : <>Generate live <span className="arrow">→</span></>}
        </button>
      </form>

      <div className="row between">
        <div className="row" style={{ gap: 6 }}>
          <span className="tiny muted">Try:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="chip" onClick={() => start(ex)} disabled={status === "running"}>
              {ex}
            </button>
          ))}
        </div>
        <span className="tag">
          Engine: {provider === "heuristic" ? "Public-signal heuristic (add LLM key for deep AI)" : `${provider} (Vercel AI SDK)`}
        </span>
      </div>

      {status !== "idle" && (
        <div className="card raised">
          <div className="row between" style={{ marginBottom: 16 }}>
            <div className="row" style={{ gap: 10 }}>
              {status === "running" && <span className="pulse-dot" />}
              <strong style={{ color: "var(--ink)" }}>
                {status === "running" ? `Researching ${input}…` : status === "done" ? `Teardown ready: /${resultSlug}` : "Generation stopped"}
              </strong>
              {mode && <span className="tag">{mode}</span>}
            </div>
            {resultSlug && status === "done" && (
              <Link href={`/${resultSlug}`} className="btn accent sm">
                Open teardown <span className="arrow">→</span>
              </Link>
            )}
          </div>

          <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
            {events.map((ev) => (
              <div key={ev.id} className="row" style={{ alignItems: "flex-start", gap: 12, padding: "8px 10px", borderRadius: 8, background: "var(--paper-2)" }}>
                <span className="tag mono" style={{ flex: "none" }}>{STAGE_LABEL[ev.stage] || ev.stage}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="small" style={{ color: "var(--ink)" }}>{ev.message}</div>
                  {ev.data && Array.isArray(ev.data.tech) && ev.data.tech.length > 0 && (
                    <div className="row" style={{ gap: 5, marginTop: 6 }}>
                      {(ev.data.tech as { name: string }[]).map((t) => (
                        <span key={t.name} className="tag observed">{t.name}</span>
                      ))}
                    </div>
                  )}
                  {ev.data && Array.isArray(ev.data.sources) && ev.data.sources.length > 0 && (
                    <div className="row" style={{ gap: 5, marginTop: 6 }}>
                      {(ev.data.sources as { id: string; kind: string; url: string }[]).map((s) => (
                        <span key={s.id} className="tag">{s.id} · {s.kind}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {error && (
              <div className="callout" style={{ borderColor: "var(--d5)", color: "var(--d5)" }}>
                <strong>Error:</strong> {error}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
