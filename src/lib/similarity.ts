import { DIMENSIONS, DIMENSION_KEYS, type DimensionKey, type Teardown } from "./schema";
import { overallScore } from "./scoring";

/**
 * Pure deterministic Architectural Twins similarity engine.
 * Combines:
 *  - 60% cosine similarity over the 7 normalized dimension scores
 *  - 25% Jaccard similarity over bottleneck types & stack layer tokens
 *  - 15% TF-IDF cosine similarity over hardProblems titles & stack choices
 */

export type ArchitecturalTwin = {
  slug: string;
  name: string;
  category: Teardown["category"];
  similarityPct: number;
  sharedAxes: string[];
  sharedPattern: string;
  score: number;
};

const DIMENSION_LABEL: Record<DimensionKey, string> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.key, d.label]),
) as Record<DimensionKey, string>;

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "into", "over", "under", "that", "this",
  "your", "their", "have", "high", "low", "multi", "per", "via", "using", "based",
  "system", "layer", "service", "services", "data", "app", "application", "engine",
  "core", "custom", "managed", "hosted", "cloud", "native", "open", "source",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, " ")
    .split(/\s+/)
    .map((tok) => tok.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

/** Normalized [0, 1] 7-axis dimension vector. */
function normalizedDimensions(t: Teardown): number[] {
  return DIMENSION_KEYS.map((k) => (t.dimensions[k].score - 1) / 4);
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 && normB === 0) return 1;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function dimensionSimilarity(a: Teardown, b: Teardown): number {
  const vecA = normalizedDimensions(a);
  const vecB = normalizedDimensions(b);
  const cos = cosineSimilarity(vecA, vecB);
  // Modulate slightly by magnitude proximity so [2,2,...] vs [5,5,...] isn't scored identically to [5,5,...] vs [5,5,...]
  let sumDiff = 0;
  for (let i = 0; i < vecA.length; i++) sumDiff += Math.abs(vecA[i] - vecB[i]);
  const proximity = 1 - sumDiff / vecA.length;
  return 0.85 * cos + 0.15 * proximity;
}

function structuralTokenSet(t: Teardown): Set<string> {
  const set = new Set<string>();
  for (const hp of t.hardProblems) {
    set.add(`type:${hp.type}`);
  }
  for (const row of t.stack) {
    for (const tok of tokenize(row.layer)) {
      set.add(`layer:${tok}`);
    }
  }
  return set;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function contentTokens(t: Teardown): string[] {
  const tokens: string[] = [];
  for (const hp of t.hardProblems) {
    tokens.push(...tokenize(hp.title));
  }
  for (const row of t.stack) {
    tokens.push(...tokenize(row.choice));
  }
  return tokens;
}

function buildIdf(docs: Map<string, string[]>): Map<string, number> {
  const df = new Map<string, number>();
  const n = docs.size;
  for (const tokens of docs.values()) {
    const unique = new Set(tokens);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [tok, count] of df.entries()) {
    idf.set(tok, Math.log((n + 1) / (count + 1)) + 1);
  }
  return idf;
}

function tfidfVector(tokens: string[], idf: Map<string, number>): Map<string, number> {
  const tf = new Map<string, number>();
  if (!tokens.length) return tf;
  for (const tok of tokens) {
    tf.set(tok, (tf.get(tok) ?? 0) + 1);
  }
  const vec = new Map<string, number>();
  for (const [tok, count] of tf.entries()) {
    const weight = (count / tokens.length) * (idf.get(tok) ?? 1);
    vec.set(tok, weight);
  }
  return vec;
}

function sparseCosine(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of a.entries()) {
    normA += v * v;
    const bv = b.get(k);
    if (bv !== undefined) dot += v * bv;
  }
  for (const v of b.values()) {
    normB += v * v;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function describeSharedArchitecture(
  target: Teardown,
  candidate: Teardown,
): { sharedAxes: string[]; sharedPattern: string } {
  const ranked = DIMENSION_KEYS.map((key, idx) => {
    const a = target.dimensions[key].score;
    const b = candidate.dimensions[key].score;
    return {
      key,
      label: DIMENSION_LABEL[key],
      a,
      b,
      diff: Math.abs(a - b),
      sum: a + b,
      idx,
    };
  });

  // Top 2-3 dimensions where both products score >= 3 and closely match
  let highMatches = ranked
    .filter((d) => d.a >= 3 && d.b >= 3 && d.diff <= 1)
    .sort((x, y) => y.sum - x.sum || x.diff - y.diff || x.idx - y.idx);

  if (highMatches.length === 0) {
    highMatches = ranked
      .filter((d) => d.a >= 3 && d.b >= 3)
      .sort((x, y) => x.diff - y.diff || y.sum - x.sum || x.idx - y.idx);
  }

  const topShared = highMatches.slice(0, 3);
  const sharedAxes = topShared.map((d) => d.label);

  if (topShared.length >= 2) {
    const [first, second] = topShared;
    return {
      sharedAxes,
      sharedPattern: `Shared complexity in ${first.label} (${first.a} vs ${first.b}) and ${second.label} (${second.a} vs ${second.b})`,
    };
  }

  if (topShared.length === 1) {
    const only = topShared[0];
    const targetTypes = new Set(target.hardProblems.map((h) => h.type));
    const sharedType = candidate.hardProblems.find((h) => targetTypes.has(h.type))?.type;
    const suffix = sharedType ? ` with overlapping ${sharedType} bottlenecks` : "";
    return {
      sharedAxes,
      sharedPattern: `Shared complexity in ${only.label} (${only.a} vs ${only.b})${suffix}`,
    };
  }

  const closest = [...ranked].sort((x, y) => x.diff - y.diff || y.sum - x.sum || x.idx - y.idx).slice(0, 2);
  return {
    sharedAxes: [],
    sharedPattern: `Similar lightweight profile across ${closest[0].label} (${closest[0].a} vs ${closest[0].b}) and ${closest[1].label} (${closest[1].a} vs ${closest[1].b})`,
  };
}

export function findArchitecturalTwins(
  target: Teardown,
  all: Teardown[],
  limit = 3,
): ArchitecturalTwin[] {
  const candidates = all.filter((item) => item.slug !== target.slug);
  if (candidates.length === 0 || limit <= 0) return [];

  // Build corpus tokens for TF-IDF across target + all candidates
  const docTokens = new Map<string, string[]>();
  docTokens.set(target.slug, contentTokens(target));
  for (const cand of candidates) {
    docTokens.set(cand.slug, contentTokens(cand));
  }
  const idf = buildIdf(docTokens);

  const targetStruct = structuralTokenSet(target);
  const targetTfidf = tfidfVector(docTokens.get(target.slug) ?? [], idf);
  const targetScore = overallScore(target);

  const scored = candidates.map((cand) => {
    const dimSim = dimensionSimilarity(target, cand);
    const structSim = jaccardSimilarity(targetStruct, structuralTokenSet(cand));
    const tfidfSim = sparseCosine(targetTfidf, tfidfVector(docTokens.get(cand.slug) ?? [], idf));

    const combined = Math.max(0, Math.min(1, 0.6 * dimSim + 0.25 * structSim + 0.15 * tfidfSim));
    const { sharedAxes, sharedPattern } = describeSharedArchitecture(target, cand);
    const candScore = overallScore(cand);

    return {
      combined,
      scoreGap: Math.abs(candScore - targetScore),
      twin: {
        slug: cand.slug,
        name: cand.name,
        category: cand.category,
        similarityPct: Math.round(combined * 100),
        sharedAxes,
        sharedPattern,
        score: candScore,
      } satisfies ArchitecturalTwin,
    };
  });

  scored.sort(
    (a, b) =>
      b.combined - a.combined ||
      a.scoreGap - b.scoreGap ||
      a.twin.slug.localeCompare(b.twin.slug),
  );

  return scored.slice(0, limit).map((entry) => entry.twin);
}
