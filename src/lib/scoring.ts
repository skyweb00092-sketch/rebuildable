import { DIMENSION_KEYS, type Teardown, type TeardownSummary, type Component } from "./schema";

/**
 * Deterministic scoring. The LLM (or curator) only rates individual
 * dimensions with reasons and evidence; the headline numbers are computed
 * here so they are comparable across products and fully reproducible.
 */

export const DIFFICULTY_LABELS = ["", "Trivial", "Easy", "Moderate", "Hard", "Very hard"] as const;

export function dimensionScores(t: Pick<Teardown, "dimensions">): number[] {
  return DIMENSION_KEYS.map((k) => t.dimensions[k].score);
}

/** Weighted blend of the mean and the hardest dimension (one very hard part dominates a build). */
export function rawDifficulty(t: Pick<Teardown, "dimensions">): number {
  const s = dimensionScores(t);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const max = Math.max(...s);
  return 0.55 * mean + 0.45 * max;
}

export function overallScore(t: Pick<Teardown, "dimensions">): number {
  return Math.min(5, Math.max(1, Math.round(rawDifficulty(t))));
}

/** 0-100 finer-grained index used for sorting and the leaderboard. */
export function difficultyIndex(t: Pick<Teardown, "dimensions">): number {
  return Math.round(((rawDifficulty(t) - 1) / 4) * 100);
}

export function scoreExplanation(t: Pick<Teardown, "dimensions">): string {
  const s = dimensionScores(t);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const max = Math.max(...s);
  const raw = 0.55 * mean + 0.45 * max;
  return `0.55 × mean (${mean.toFixed(2)}) + 0.45 × hardest (${max}) = ${raw.toFixed(2)} → ${overallScore(t)}/5`;
}

export type Tier = Component["tier"];
const TIER_ORDER: Tier[] = ["core", "mvp", "parity"];

export function componentsUpTo(t: Pick<Teardown, "components">, tier: Tier): Component[] {
  const max = TIER_ORDER.indexOf(tier);
  return t.components.filter((c) => TIER_ORDER.indexOf(c.tier) <= max);
}

export function sumDays(components: Component[], foundation: [number, number]): [number, number] {
  const lo = components.reduce((a, c) => a + c.days[0], foundation[0]);
  const hi = components.reduce((a, c) => a + c.days[1], foundation[1]);
  return [Math.round(lo), Math.round(hi)];
}

export function tierDays(t: Pick<Teardown, "components" | "foundationDays">, tier: Tier): [number, number] {
  return sumDays(componentsUpTo(t, tier), t.foundationDays);
}

export function fmtRange([lo, hi]: [number, number], unit = "days"): string {
  const sep = unit === "d" ? "" : " ";
  return lo === hi ? `${lo}${sep}${unit}` : `${lo}–${hi}${sep}${unit}`;
}

/* ---------------- Lock-in / portability ---------------- */

export type LockInBreakdown = { label: string; points: number; max: number; status: string; note: string; evidence: string[] }[];

export function lockInBreakdown(t: Pick<Teardown, "lockIn">): LockInBreakdown {
  const { export: ex, api, openFormats, planGated } = t.lockIn;
  const pts = (s: string, full: number) => (s === "yes" ? full : s === "partial" ? full / 2 : 0);
  return [
    { label: "Data export", points: pts(ex.status, 4), max: 4, status: ex.status, note: ex.note, evidence: ex.evidence },
    { label: "Public API", points: pts(api.status, 3), max: 3, status: api.status, note: api.note, evidence: api.evidence },
    { label: "Open formats", points: pts(openFormats.status, 2), max: 2, status: openFormats.status, note: openFormats.note, evidence: openFormats.evidence },
    {
      label: "Not plan-gated",
      points: planGated.status === "no" ? 1 : planGated.status === "partial" ? 0.5 : 0,
      max: 1,
      status: planGated.status === "yes" ? "gated" : planGated.status === "no" ? "open" : planGated.status,
      note: planGated.note,
      evidence: planGated.evidence,
    },
  ];
}

/** Portability score 0-10 (higher = easier to leave). null when evidence is too thin. */
export function lockInScore(t: Pick<Teardown, "lockIn">): number | null {
  const signals = [t.lockIn.export, t.lockIn.api, t.lockIn.openFormats, t.lockIn.planGated];
  const unknown = signals.filter((s) => s.status === "unknown").length;
  if (unknown >= 2) return null;
  const total = lockInBreakdown(t).reduce((a, r) => a + r.points, 0);
  return Math.round(total * 10) / 10;
}

export function lockInLabel(score: number | null): string {
  if (score === null) return "Not enough evidence";
  if (score >= 8) return "Highly portable";
  if (score >= 5) return "Moderately portable";
  if (score >= 3) return "Some lock-in";
  return "Strong lock-in";
}

/* ---------------- Summary ---------------- */

export function summarize(t: Teardown, views = 0): TeardownSummary {
  const score = overallScore(t);
  const hardest = [...t.hardProblems].sort((a, b) => rank(b.difficulty) - rank(a.difficulty))[0];
  return {
    slug: t.slug,
    name: t.name,
    domain: t.domain,
    category: t.category,
    tagline: t.tagline,
    score,
    label: DIFFICULTY_LABELS[score],
    coreDays: tierDays(t, "core"),
    mvpDays: tierDays(t, "mvp"),
    approach: t.verdict.approach,
    verdict: t.verdict.headline,
    hardest: hardest?.title ?? "",
    lockInScore: lockInScore(t),
    researchedAt: t.researchedAt,
    confidence: t.confidence,
    alternatives: t.alternatives.map((a) => a.name),
    views,
  };
}

function rank(d: string) {
  return d === "extreme" ? 3 : d === "high" ? 2 : 1;
}

export type CitationStats = {
  totalFacts: number;
  quoteBackedCount: number;
  sourceLinkedCount: number;
  inferredCount: number;
  quoteBackedPct: number;
  sourceLinkedPct: number;
};

/**
 * Transparent citation coverage breakdown:
 * - `sourceLinkedCount`: non-inferred facts attached to a valid sourceId.
 * - `quoteBackedCount`: non-inferred facts with BOTH a valid sourceId AND a non-empty verbatim quote.
 * - `inferredCount`: facts explicitly marked `inferred`.
 */
export function citationStats(
  t: Pick<Teardown, "facts"> & { sources?: Teardown["sources"] },
): CitationStats {
  const totalFacts = t.facts.length;
  if (totalFacts === 0) {
    return {
      totalFacts: 0,
      quoteBackedCount: 0,
      sourceLinkedCount: 0,
      inferredCount: 0,
      quoteBackedPct: 0,
      sourceLinkedPct: 0,
    };
  }
  const validSourceIds = t.sources ? new Set(t.sources.map((s) => s.id)) : null;
  const hasValidSource = (sourceId?: string) =>
    Boolean(sourceId && (!validSourceIds || validSourceIds.has(sourceId)));

  let quoteBackedCount = 0;
  let sourceLinkedCount = 0;
  let inferredCount = 0;

  for (const f of t.facts) {
    if (f.label === "inferred") {
      inferredCount++;
      continue;
    }
    if (hasValidSource(f.sourceId)) {
      sourceLinkedCount++;
      if (typeof f.quote === "string" && f.quote.trim().length > 0) {
        quoteBackedCount++;
      }
    }
  }

  return {
    totalFacts,
    quoteBackedCount,
    sourceLinkedCount,
    inferredCount,
    quoteBackedPct: Math.round((quoteBackedCount / totalFacts) * 1000) / 10,
    sourceLinkedPct: Math.round((sourceLinkedCount / totalFacts) * 1000) / 10,
  };
}

/** Honest percentage (0..100) of facts backed by BOTH a valid sourceId and a non-empty quote. */
export function groundedPct(
  t: Pick<Teardown, "facts"> & { sources?: Teardown["sources"] },
): number {
  return citationStats(t).quoteBackedPct;
}

/** Grounding ratio (0..1): share of facts backed by both a valid sourceId and a non-empty verbatim quote. */
export function groundingRatio(
  t: Pick<Teardown, "facts"> & { sources?: Teardown["sources"] },
): number {
  const s = citationStats(t);
  return s.totalFacts > 0 ? s.quoteBackedCount / s.totalFacts : 0;
}

