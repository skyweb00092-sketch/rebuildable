import type { CSSProperties, ReactNode } from "react";
import { hueFor } from "@/lib/site";
import { DIFFICULTY_LABELS } from "@/lib/scoring";

export function MonoLogo({ name, size = 40 }: { name: string; size?: number }) {
  const style = { "--h": hueFor(name), "--size": `${size}px` } as CSSProperties;
  return (
    <span className="mono-logo" style={style} aria-hidden>
      {name.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function DScore({ score, size = "1rem", showLabel = false }: { score: number; size?: string; showLabel?: boolean }) {
  return (
    <span className={`dscore d${score}`} style={{ fontSize: size }} title={`${score}/5 · ${DIFFICULTY_LABELS[score]}`}>
      {score}
      <span className="of">/5</span>
      {showLabel && <span style={{ marginLeft: 8, fontFamily: "var(--font-sans)", fontWeight: 560, fontSize: "0.6em", color: "var(--dcol)" }}>{DIFFICULTY_LABELS[score]}</span>}
    </span>
  );
}

export function DBar({ score }: { score: number }) {
  return (
    <span className={`dbar d${score}`} aria-label={`Difficulty ${score} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= score ? "on" : ""} />
      ))}
    </span>
  );
}

export function EvidenceTag({ label }: { label: "observed" | "stated" | "inferred" }) {
  const title =
    label === "observed" ? "We measured this from fetched pages or headers" : label === "stated" ? "A fetched source says this" : "Our own reasoning, not directly sourced";
  return (
    <span className={`tag ${label}`} title={title}>
      {label}
    </span>
  );
}

export function Kicker({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return <div className={`kicker${accent ? " accent" : ""}`}>{children}</div>;
}

export function ConfidenceTag({ level }: { level: "low" | "medium" | "high" }) {
  return <span className={`tag ${level === "high" ? "observed" : level === "medium" ? "stated" : "inferred"}`}>{level} confidence</span>;
}

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div>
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
