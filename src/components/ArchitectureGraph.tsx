"use client";

import { useState } from "react";
import type { Teardown } from "@/lib/schema";
import { EvidenceTag } from "./ui";

/**
 * Clean hairline stack inspector — zero nested boxes, clear active selection,
 * direct evidence jump links, and external platform dependencies alongside.
 */
export function ArchitectureGraph({ teardown }: { teardown: Teardown }) {
  const [active, setActive] = useState<number>(0);
  const rows = teardown.stack;
  const current = rows[active];

  return (
    <div style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)" }} className="arch-split">
        <div style={{ borderRight: "1px solid var(--line)" }} className="arch-list">
          {rows.map((row, idx) => {
            const on = idx === active;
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
                <EvidenceTag label={row.label} />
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

      <style jsx>{`
        @media (max-width: 760px) {
          .arch-split { grid-template-columns: 1fr !important; }
          .arch-list { border-right: 0 !important; border-bottom: 1px solid var(--line); }
        }
      `}</style>
    </div>
  );
}
