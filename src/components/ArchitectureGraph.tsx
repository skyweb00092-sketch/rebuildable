"use client";

import { useState } from "react";
import type { Teardown } from "@/lib/schema";
import { EvidenceTag } from "./ui";

type StressMode = "baseline" | "traffic10x" | "api429" | "offline";

const STRESS_MODES: { id: StressMode; label: string; summary: string }[] = [
  { id: "baseline", label: "Baseline", summary: "Nominal operating architecture with observed and inferred stack layers." },
  { id: "traffic10x", label: "10× Traffic", summary: "Simulates a 10× burst in concurrent users, writes, and fan-out load." },
  { id: "api429", label: "3rd-party 429", summary: "Simulates upstream API rate limits, webhook delays, or token expiry." },
  { id: "offline", label: "Offline / Partition", summary: "Simulates client disconnects, mobile flaky links, and multi-user edit convergence." },
];

function stressImpact(
  mode: StressMode,
  layer: string,
  choice: string,
  t: Teardown,
): { level: "none" | "watch" | "critical"; note: string } {
  if (mode === "baseline") return { level: "none", note: "" };
  const text = `${layer} ${choice}`.toLowerCase();

  if (mode === "traffic10x") {
    if (/database|postgres|mysql|scylla|clickhouse|storage|shard/.test(text)) {
      return {
        level: t.dimensions.data.score >= 4 ? "critical" : "watch",
        note: "Connection pooling, read replicas, and partition keys become mandatory before CPU saturates.",
      };
    }
    if (/realtime|websocket|gateway|sync|voice|sfu|queue|worker|kafka|redis/.test(text)) {
      return {
        level: t.dimensions.realtime.score >= 4 || t.dimensions.infra.score >= 4 ? "critical" : "watch",
        note: "Fan-out amplification and backpressure queues require bounded buffers and horizontal sharding.",
      };
    }
    if (/edge|cdn|cloudflare|vercel|cloudfront/.test(text)) {
      return { level: "watch", note: "Absorbs static/read spikes cleanly if cache-control and stale-while-revalidate are tuned." };
    }
    return { level: "none", note: "Stateless layer scales horizontally behind load balancing." };
  }

  if (mode === "api429") {
    if (/api|sync|job|queue|worker|connector|runtime|payment|auth|edge/.test(text) || t.platforms.length > 0) {
      if (t.dimensions.integrations.score >= 4 && /api|sync|job|queue|worker|connector|backend/.test(text)) {
        return {
          level: "critical",
          note: "Needs per-tenant token buckets, exponential backoff with jitter, idempotency keys, and dead-letter queues.",
        };
      }
      if (/api|job|queue|worker|backend|payment/.test(text)) {
        return { level: "watch", note: "Cache upstream reads aggressively and degrade webhooks to durable retry queues." };
      }
    }
    return { level: "none", note: "Isolated from upstream third-party quota limits." };
  }

  // offline / partition
  if (/client|frontend|sync|canvas|realtime|desktop|mobile|sqlite|indexeddb|crdt/.test(text)) {
    return {
      level: t.dimensions.realtime.score >= 4 || t.dimensions.frontend.score >= 4 ? "critical" : "watch",
      note: "Requires optimistic local mutations, IndexedDB/SQLite queue, and deterministic conflict resolution (CRDT or server-ordered rebase).",
    };
  }
  if (/database|postgres|api|backend/.test(text)) {
    return { level: "watch", note: "Must handle replayed mutations idempotently when partitioned clients reconnect." };
  }
  return { level: "none", note: "Unaffected during client-side disconnects." };
}

/**
 * Flush split-pane architecture inspector with an interactive Failure-Mode Simulator.
 */
export function ArchitectureGraph({ teardown }: { teardown: Teardown }) {
  const [active, setActive] = useState<number>(0);
  const [stress, setStress] = useState<StressMode>("baseline");
  const rows = teardown.stack;
  const current = rows[active];
  const currentImpact = current ? stressImpact(stress, current.layer, current.choice, teardown) : { level: "none" as const, note: "" };
  const stressMeta = STRESS_MODES.find((m) => m.id === stress)!;

  return (
    <div className="stack" style={{ "--gap": "14px" } as React.CSSProperties}>
      <div className="row between" style={{ gap: 12 }}>
        <div className="seg" role="group" aria-label="Failure-mode simulator">
          {STRESS_MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={stress === m.id} onClick={() => setStress(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <span className="tiny faint">{stressMeta.summary}</span>
      </div>

      <div style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)" }} className="arch-split">
          <div style={{ borderRight: "1px solid var(--line)" }} className="arch-list">
            {rows.map((row, idx) => {
              const on = idx === active;
              const imp = stressImpact(stress, row.layer, row.choice, teardown);
              return (
                <button
                  key={`${row.layer}-${idx}`}
                  type="button"
                  onClick={() => setActive(idx)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    cursor: "pointer",
                    padding: "13px 16px 13px 12px",
                    border: 0,
                    borderBottom: idx < rows.length - 1 ? "1px solid var(--line)" : 0,
                    background: on ? "var(--surface-subtle)" : "transparent",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    transition: "background 0.12s var(--ease)",
                  }}
                >
                  <span style={{ minWidth: 0 }}>
                    <span className="tiny faint" style={{ display: "block" }}>{row.layer}</span>
                    <span style={{ fontWeight: 500, color: "var(--ink)" }}>{row.choice}</span>
                  </span>
                  <span className="row" style={{ gap: 6, flex: "none" }}>
                    {imp.level === "critical" && <span className="tag accent">bottleneck</span>}
                    {imp.level === "watch" && <span className="tag">watch</span>}
                    <EvidenceTag label={row.label} />
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
            {current && (
              <>
                <div className="row between">
                  <span className="tiny faint">{current.layer}</span>
                  <EvidenceTag label={current.label} />
                </div>
                <div className="h3">{current.choice}</div>
                <p className="small muted" style={{ margin: 0 }}>{current.reason}</p>
                {stress !== "baseline" && currentImpact.note && (
                  <div className={`callout ${currentImpact.level === "critical" ? "accent" : ""}`}>
                    <div className="tiny" style={{ color: currentImpact.level === "critical" ? "var(--accent)" : "var(--ink-3)", marginBottom: 4 }}>
                      {stressMeta.label} impact · {currentImpact.level}
                    </div>
                    <div className="small">{currentImpact.note}</div>
                  </div>
                )}
                {current.evidence.length > 0 && (
                  <div className="tiny faint">
                    Sources:{" "}
                    {current.evidence.map((id) => (
                      <a key={id} href={`#fact-${id}`} className="cite">[{id}]</a>
                    ))}
                  </div>
                )}
              </>
            )}

            {teardown.platforms.length > 0 && (
              <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid var(--line)" }}>
                <div className="tiny faint" style={{ marginBottom: 8 }}>External platform dependencies</div>
                <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
                  {teardown.platforms.map((p) => (
                    <div key={p.name} className="small muted">
                      <strong>{p.name}</strong> — {p.role}. {p.risk}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        @media (max-width: 760px) {
          .arch-split { grid-template-columns: 1fr !important; }
          .arch-list { border-right: 0 !important; border-bottom: 1px solid var(--line); }
        }
      `}</style>
    </div>
  );
}
