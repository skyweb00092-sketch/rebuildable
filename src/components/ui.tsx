import type { ReactNode } from "react";
import { DIFFICULTY_LABELS } from "@/lib/scoring";
import { DIMENSIONS } from "@/lib/schema";

export function MonoLogo({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span className="mono-logo" style={{ "--size": `${size}px` } as React.CSSProperties} aria-hidden>
      {name.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Rebuildable signature: 7-bar complexity silhouette showing all 7 engineering axes at a glance. */
export function Fingerprint({ scores }: { scores: number[] }) {
  const title = DIMENSIONS.map((d, i) => `${d.label}: ${scores[i] ?? 1}/5`).join(" · ");
  return (
    <span className="fingerprint" title={title} aria-label={title}>
      {scores.map((s, i) => (
        <i key={i} className={s >= 4 ? "hi" : s === 3 ? "mid" : ""} style={{ height: `${Math.max(3, s * 3.4)}px` }} />
      ))}
    </span>
  );
}

export function DScore({ score, size = "0.95rem", showLabel = false }: { score: number; size?: string; showLabel?: boolean }) {
  return (
    <span className={`dscore d${score}`} style={{ fontSize: size }} title={`${score}/5 · ${DIFFICULTY_LABELS[score]}`}>
      {score}
      <span className="of">/5</span>
      {showLabel && (
        <span style={{ marginLeft: 8, fontFamily: "var(--font-sans)", fontWeight: 400, fontSize: "0.78em", color: "var(--ink-2)" }}>
          {DIFFICULTY_LABELS[score]}
        </span>
      )}
    </span>
  );
}

export function DBar({ score }: { score: number }) {
  return (
    <span className="meter" style={{ width: 48, display: "inline-block" }} aria-label={`Difficulty ${score} of 5`}>
      <span className={`d${score}`} style={{ width: `${score * 20}%`, background: "var(--dcol)" }} />
    </span>
  );
}

export function EvidenceTag({ label }: { label: "observed" | "stated" | "inferred" }) {
  const title =
    label === "observed"
      ? "Measured directly from fetched pages, headers, or DNS"
      : label === "stated"
        ? "Published in a fetched public source"
        : "Engineering estimate inferred from category norms";
  return (
    <span className={`tag ${label}`} title={title}>
      {label}
    </span>
  );
}

/** Subtle section label only when context genuinely needs disambiguation — never uppercase-shouted. */
export function Kicker({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return <div className={`tiny ${accent ? "" : "faint"}`} style={accent ? { color: "var(--accent)" } : undefined}>{children}</div>;
}

export function ConfidenceTag({ level }: { level: "low" | "medium" | "high" }) {
  return <span className={`tag ${level === "high" ? "observed" : level === "medium" ? "stated" : "inferred"}`}>{level} confidence</span>;
}

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div style={{ borderTop: "1px solid var(--line)" }}>
      {items.map((f) => (
        <details className="faq" key={f.q}>
          <summary>{f.q}</summary>
          <p>{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export function faqJsonLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
