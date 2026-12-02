"use client";

import { useState } from "react";
import type { Teardown } from "@/lib/schema";
import { EvidenceTag } from "./ui";

export function ArchitectureGraph({ teardown }: { teardown: Teardown }) {
  const [active, setActive] = useState<number>(0);
  const rows = teardown.stack;

  return (
    <div className="card" style={{ padding: 20 }}>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <div className="kicker">Interactive blueprint</div>
          <div className="small muted">Click any layer to inspect rationale and evidence labels.</div>
        </div>
        {teardown.platforms.length > 0 && (
          <span className="tag">{teardown.platforms.length} external platform{teardown.platforms.length > 1 ? "s" : ""}</span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)", gap: 16 }} className="arch-grid">
        <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
          {rows.map((row, idx) => {
            const selected = idx === active;
            return (
              <div key={`${row.layer}-${idx}`} style={{ display: "flex", flexDirection: "column", alignItems: "stretch" }}>
                <button
                  type="button"
                  onClick={() => setActive(idx)}
                  style={{
                    textAlign: "left",
                    cursor: "pointer",
                    padding: "11px 14px",
                    borderRadius: 10,
                    background: selected ? "var(--paper-2)" : "var(--card)",
                    border: selected ? "1.5px solid var(--accent)" : "1px solid var(--rule)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    transition: "border-color .15s, background .15s",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="tiny mono muted" style={{ textTransform: "uppercase", letterSpacing: "0.08em" }}>
                      {String(idx + 1).padStart(2, "0")} · {row.layer}
                    </div>
                    <div style={{ fontWeight: 600, color: "var(--ink)", marginTop: 2 }}>{row.choice}</div>
                  </div>
                  <EvidenceTag label={row.label} />
                </button>
                {idx < rows.length - 1 && (
                  <div aria-hidden style={{ height: 10, borderLeft: "1.5px dashed var(--rule-strong)", marginLeft: 22 }} />
                )}
              </div>
            );
          })}
        </div>

        <div className="card tint" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          {rows[active] && (
            <>
              <div className="row between">
                <span className="kicker accent">{rows[active].layer}</span>
                <EvidenceTag label={rows[active].label} />
              </div>
              <div className="h3">{rows[active].choice}</div>
              <p className="small" style={{ color: "var(--ink-2)", margin: 0 }}>{rows[active].reason}</p>
              {rows[active].evidence.length > 0 && (
                <div className="row" style={{ gap: 6 }}>
                  <span className="tiny muted">Evidence:</span>
                  {rows[active].evidence.map((id) => (
                    <a key={id} href={`#fact-${id}`} className="tag observed">{id}</a>
                  ))}
                </div>
              )}
            </>
          )}

          {teardown.platforms.length > 0 && (
            <div style={{ marginTop: "auto", paddingTop: 12, borderTop: "1px solid var(--rule)" }}>
              <div className="kicker" style={{ marginBottom: 8 }}>External platform dependencies</div>
              <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
                {teardown.platforms.map((p) => (
                  <div key={p.name} className="small">
                    <strong style={{ color: "var(--ink)" }}>{p.name}</strong>
                    <span className="muted"> — {p.role}. </span>
                    <span className="muted">{p.risk}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <style jsx>{`
        @media (max-width: 780px) {
          .arch-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
