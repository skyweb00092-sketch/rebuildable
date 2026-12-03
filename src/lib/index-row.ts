import { DIMENSION_KEYS, type Teardown, type TeardownSummary } from "./schema";
import { overallScore, DIFFICULTY_LABELS, tierDays, lockInScore } from "./scoring";

/** Extended summary including the 7-axis complexity vector for the signature fingerprint bar in directory rows. */
export type IndexRow = TeardownSummary & {
  dims: number[];
};

export function toIndexRow(t: Teardown, views = 0): IndexRow {
  const score = overallScore(t);
  const hardest = [...t.hardProblems].sort((a, b) => (b.difficulty === "extreme" ? 3 : b.difficulty === "high" ? 2 : 1) - (a.difficulty === "extreme" ? 3 : a.difficulty === "high" ? 2 : 1))[0];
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
    dims: DIMENSION_KEYS.map((k) => t.dimensions[k].score),
  };
}
