import { DIMENSIONS, type Teardown } from "./schema";
import { overallScore, tierDays, lockInScore, fmtRange } from "./scoring";

export type Change = { kind: "score" | "dimension" | "timeline" | "stack" | "alternatives" | "components" | "lockin" | "verdict" | "facts"; text: string; direction?: "up" | "down" | "neutral" };

/** Human-readable diff between two teardown versions, used for change tracking. */
export function diffTeardowns(prev: Teardown, next: Teardown): Change[] {
  const out: Change[] = [];
  const ps = overallScore(prev), ns = overallScore(next);
  if (ps !== ns) out.push({ kind: "score", text: `Difficulty ${ps}/5 → ${ns}/5`, direction: ns > ps ? "up" : "down" });

  for (const d of DIMENSIONS) {
    const a = prev.dimensions[d.key].score, b = next.dimensions[d.key].score;
    if (a !== b) out.push({ kind: "dimension", text: `${d.label}: ${a} → ${b}`, direction: b > a ? "up" : "down" });
  }

  const pm = tierDays(prev, "mvp"), nm = tierDays(next, "mvp");
  if (pm[0] !== nm[0] || pm[1] !== nm[1]) {
    out.push({ kind: "timeline", text: `MVP estimate ${fmtRange(pm)} → ${fmtRange(nm)}`, direction: nm[1] > pm[1] ? "up" : "down" });
  }

  if (prev.verdict.headline !== next.verdict.headline) out.push({ kind: "verdict", text: `Verdict changed: “${prev.verdict.headline}” → “${next.verdict.headline}”`, direction: "neutral" });

  setDiff(prev.stack.map((s) => `${s.layer}: ${s.choice}`), next.stack.map((s) => `${s.layer}: ${s.choice}`), "stack", "Stack", out);
  setDiff(prev.alternatives.map((a) => a.name), next.alternatives.map((a) => a.name), "alternatives", "Alternative", out);
  setDiff(prev.components.map((c) => c.name), next.components.map((c) => c.name), "components", "Component", out);

  const pl = lockInScore(prev), nl = lockInScore(next);
  if (pl !== nl) out.push({ kind: "lockin", text: `Portability ${pl ?? "n/a"} → ${nl ?? "n/a"} /10`, direction: (nl ?? 0) > (pl ?? 0) ? "up" : "down" });

  const df = next.facts.length - prev.facts.length;
  if (df !== 0) out.push({ kind: "facts", text: `${df > 0 ? "+" : ""}${df} evidence facts`, direction: "neutral" });
  return out;
}

function setDiff(a: string[], b: string[], kind: Change["kind"], noun: string, out: Change[]) {
  const A = new Set(a), B = new Set(b);
  for (const x of b) if (!A.has(x)) out.push({ kind, text: `${noun} added: ${x}`, direction: "neutral" });
  for (const x of a) if (!B.has(x)) out.push({ kind, text: `${noun} removed: ${x}`, direction: "neutral" });
}
