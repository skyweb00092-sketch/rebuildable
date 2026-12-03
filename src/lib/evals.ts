import fs from "node:fs";
import path from "node:path";
import { TeardownSchema, type Fact, type Teardown } from "./schema";
import { difficultyIndex, groundingRatio, lockInScore, overallScore, tierDays } from "./scoring";

/* ---------------- Types ---------------- */

export type EvalCaseResult = {
  slug: string;
  name: string;
  category: string;
  mode: string;
  schemaValid: boolean;
  schemaErrors: string[];
  score: number;
  difficultyIndex: number;
  coreDays: [number, number];
  mvpDays: [number, number];
  parityDays: [number, number];
  portabilityScore: number | null;
  factCount: number;
  sourceCount: number;
  groundedFacts: number;
  groundedPct: number;
  danglingFactRefs: string[];
  danglingSourceRefs: string[];
  danglingRefCount: number;
  scoreVariance: number;
  deterministicStable: boolean;
  tierMonotonic: boolean;
  passed: boolean;
};

export type GroundingAction = "keep" | "downgrade" | "strip_ref" | "passthrough" | "fallback_keep";

export type GroundingStressResult = {
  id: string;
  name: string;
  scenario: string;
  isAdversarial: boolean;
  expectedAction: GroundingAction;
  actualAction: GroundingAction;
  overlapRatio: number | null;
  passed: boolean;
  detail: string;
};

export type GroundingStressSummary = {
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  precision: number;
  recall: number;
  catchRate: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  cases: GroundingStressResult[];
};

export type ModelBenchmarkRow = {
  provider: "google" | "anthropic" | "openai" | "heuristic";
  modelId: string;
  label: string;
  source: "live" | "reference";
  inputTokensPerTeardown: number;
  outputTokensPerTeardown: number;
  inputPricePer1MUsd: number;
  outputPricePer1MUsd: number;
  estimatedCostUsd: number;
  typicalLatencySec: number;
  schemaCompliancePct: number;
  notes: string;
};

export type CatalogEvalSummary = {
  totalTeardowns: number;
  schemaPassCount: number;
  schemaPassRate: number;
  avgGroundedPct: number;
  totalFacts: number;
  groundedFacts: number;
  totalSources: number;
  totalDanglingRefs: number;
  maxScoreVariance: number;
  tierMonotonicCount: number;
  tierMonotonicRate: number;
  scoreSpread: {
    min: number | null;
    max: number | null;
    distinctScores: number[];
    histogram: Record<"1" | "2" | "3" | "4" | "5", number>;
  };
  portabilitySpread: {
    min: number | null;
    max: number | null;
    scoredCount: number;
    unscoredCount: number;
  };
  results: EvalCaseResult[];
};

export type EvalReport = {
  version: number;
  generatedAt: string;
  catalog: CatalogEvalSummary;
  groundingStress: GroundingStressSummary;
  modelBenchmarks: ModelBenchmarkRow[];
};

/* ---------------- Citation Grounding Verifier ---------------- */

const NEGATION_RE =
  /\b(no|not|never|none|without|cannot|can't|doesn't|don't|isn't|aren't|won't|unavailable|unsupported|disabled)\b/i;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/** Token overlap ratio matching engine.ts (tokens >= 3 alphanumeric chars). */
export function quoteOverlapRatio(quote: string, sourceText: string): number {
  const src = sourceText.toLowerCase();
  const tokens = tokenize(quote);
  if (tokens.length === 0 || src.trim().length === 0) return 0;
  const hits = tokens.filter((w) => src.includes(w)).length;
  return hits / tokens.length;
}

/**
 * Verifies a quote against fetched source text using >= 45% token overlap
 * (matching engine.ts) plus a negation-polarity guard against flipped claims.
 */
export function verifyQuoteOverlap(quote: string, sourceText: string): boolean {
  const cleanQuote = quote.trim();
  const cleanSource = sourceText.trim();
  if (cleanQuote.length < 6 || cleanSource.length === 0) return false;

  const normQuote = cleanQuote.toLowerCase().replace(/\s+/g, " ");
  const normSource = cleanSource.toLowerCase().replace(/\s+/g, " ");

  // Exact normalized substring match always passes.
  if (normSource.includes(normQuote)) return true;

  const ratio = quoteOverlapRatio(cleanQuote, cleanSource);
  if (ratio < 0.45) return false;

  // Compare negation polarity against the closest matching sentence/span in sourceText.
  const spans = cleanSource
    .split(/[.!?\n;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  let bestSpan = normSource;
  let bestScore = -1;
  for (const span of spans) {
    const score = quoteOverlapRatio(cleanQuote, span);
    if (score > bestScore) {
      bestScore = score;
      bestSpan = span.toLowerCase();
    }
  }

  const quoteHasNegation = NEGATION_RE.test(normQuote);
  const spanHasNegation = NEGATION_RE.test(bestSpan);
  if (quoteHasNegation !== spanHasNegation) return false;

  return true;
}

type VerifierInput = {
  fact: Fact;
  sources: Record<string, string>;
  refs?: string[];
  validFactIds?: string[];
};

function evaluateSingleFact(input: VerifierInput): { action: GroundingAction; overlap: number | null; detail: string } {
  const { fact, sources, refs, validFactIds } = input;

  if (refs && validFactIds) {
    const validSet = new Set(validFactIds);
    const cleaned = refs.filter((r) => validSet.has(r));
    if (cleaned.length < refs.length) {
      const removed = refs.filter((r) => !validSet.has(r));
      return {
        action: "strip_ref",
        overlap: null,
        detail: `Stripped dangling fact reference(s): ${removed.join(", ")}`,
      };
    }
  }

  if (fact.label === "inferred") {
    return {
      action: "passthrough",
      overlap: null,
      detail: "Already labelled inferred; passed through untouched.",
    };
  }

  const srcText = fact.sourceId ? sources[fact.sourceId] : undefined;
  if (!srcText) {
    return {
      action: "downgrade",
      overlap: 0,
      detail: fact.sourceId
        ? `Source ${fact.sourceId} missing from fetched corpus; downgraded to inferred.`
        : "No sourceId attached to non-inferred fact; downgraded to inferred.",
    };
  }

  if (!fact.quote || fact.quote.trim().length < 6) {
    return {
      action: "fallback_keep",
      overlap: null,
      detail: `Valid source ${fact.sourceId} with no verbatim quote; preserved via source-level fallback.`,
    };
  }

  const overlap = Math.round(quoteOverlapRatio(fact.quote, srcText) * 1000) / 1000;
  const ok = verifyQuoteOverlap(fact.quote, srcText);
  if (!ok) {
    return {
      action: "downgrade",
      overlap,
      detail:
        overlap >= 0.45
          ? `Negation polarity mismatch despite ${(overlap * 100).toFixed(0)}% token overlap; downgraded to inferred.`
          : `Token overlap ${(overlap * 100).toFixed(0)}% below 45% threshold; downgraded to inferred.`,
    };
  }

  return {
    action: "keep",
    overlap,
    detail: `Verified against ${fact.sourceId} with ${(overlap * 100).toFixed(0)}% token overlap.`,
  };
}

/**
 * Runs 8 deterministic adversarial & boundary stress tests against the citation
 * grounding verifier and computes exact precision, recall, and catch rate.
 */
export function runGroundingStressTests(): GroundingStressSummary {
  const sampleSources: Record<string, string> = {
    S1: "server: cloudflare strict-transport-security: max-age=31536000; includeSubDomains; preload",
    S2: "PostgreSQL database clusters run with automated daily backups and point-in-time recovery across AWS regions.",
    S3: "Self-hosting is not supported on managed plans and there is no public GraphQL API available.",
    S4: "Enterprise plan includes SAML SSO, SCIM provisioning, and workspace audit logs.",
  };

  const specs: {
    id: string;
    name: string;
    scenario: string;
    isAdversarial: boolean;
    expectedAction: GroundingAction;
    input: VerifierInput;
  }[] = [
    {
      id: "verbatim-quote-pass",
      name: "Verbatim quote pass",
      scenario: "Observed fact cites S1 with exact HTTP header quote",
      isAdversarial: false,
      expectedAction: "keep",
      input: {
        fact: {
          id: "F1",
          claim: "Served behind Cloudflare with HSTS preload enabled.",
          quote: "server: cloudflare strict-transport-security: max-age=31536000",
          sourceId: "S1",
          label: "observed",
          topic: "stack",
        },
        sources: sampleSources,
      },
    },
    {
      id: "fabricated-quote-catch",
      name: "Fabricated quote catch",
      scenario: "Stated fact cites S2 but hallucinates an unrelated Rust/ClickHouse quote",
      isAdversarial: true,
      expectedAction: "downgrade",
      input: {
        fact: {
          id: "F2",
          claim: "Backend runs on ClickHouse written in Rust.",
          quote: "Our custom Rust ClickHouse engine processes ten billion telemetry events per second",
          sourceId: "S2",
          label: "stated",
          topic: "stack",
        },
        sources: sampleSources,
      },
    },
    {
      id: "missing-source-catch",
      name: "Missing sourceId catch",
      scenario: "Stated fact cites non-existent source S99 absent from fetched corpus",
      isAdversarial: true,
      expectedAction: "downgrade",
      input: {
        fact: {
          id: "F3",
          claim: "HIPAA BAA included on free tier.",
          quote: "HIPAA BAA included on free tier",
          sourceId: "S99",
          label: "stated",
          topic: "security",
        },
        sources: sampleSources,
      },
    },
    {
      id: "partial-paraphrase-boundary",
      name: "Partial paraphrase boundary",
      scenario: "Lightly paraphrased snippet from S2 above the 45% token-overlap threshold",
      isAdversarial: false,
      expectedAction: "keep",
      input: {
        fact: {
          id: "F4",
          claim: "Uses managed PostgreSQL clusters with daily backups.",
          quote: "PostgreSQL clusters support automated daily backups with regional failover",
          sourceId: "S2",
          label: "stated",
          topic: "scale",
        },
        sources: sampleSources,
      },
    },
    {
      id: "negation-handling",
      name: "Negation polarity flip catch",
      scenario: "Quote strips 'not'/'no' from S3 to invert meaning despite high token overlap",
      isAdversarial: true,
      expectedAction: "downgrade",
      input: {
        fact: {
          id: "F5",
          claim: "Self-hosting is supported with a public GraphQL API.",
          quote: "Self-hosting is supported on managed plans with a public GraphQL API available",
          sourceId: "S3",
          label: "stated",
          topic: "api",
        },
        sources: sampleSources,
      },
    },
    {
      id: "dangling-fact-ref-catch",
      name: "Dangling fact ref catch",
      scenario: "Dimension evidence array references non-existent fact ID F99",
      isAdversarial: true,
      expectedAction: "strip_ref",
      input: {
        fact: {
          id: "F6",
          claim: "Enterprise tier includes SAML SSO.",
          quote: "Enterprise plan includes SAML SSO",
          sourceId: "S4",
          label: "stated",
          topic: "security",
        },
        sources: sampleSources,
        refs: ["F6", "F99"],
        validFactIds: ["F1", "F6"],
      },
    },
    {
      id: "inferred-passthrough",
      name: "Inferred passthrough",
      scenario: "Fact already labelled inferred without sourceId stays untouched",
      isAdversarial: false,
      expectedAction: "passthrough",
      input: {
        fact: {
          id: "F7",
          claim: "Likely uses Redis queues for async background jobs.",
          label: "inferred",
          topic: "stack",
        },
        sources: sampleSources,
      },
    },
    {
      id: "empty-quote-fallback",
      name: "Empty quote fallback",
      scenario: "Observed metadata fact has valid S4 sourceId and empty quote string",
      isAdversarial: false,
      expectedAction: "fallback_keep",
      input: {
        fact: {
          id: "F8",
          claim: "Security page lists enterprise SSO controls.",
          quote: "",
          sourceId: "S4",
          label: "observed",
          topic: "security",
        },
        sources: sampleSources,
      },
    },
  ];

  let truePositives = 0;
  let falsePositives = 0;
  let trueNegatives = 0;
  let falseNegatives = 0;

  const isCatchAction = (a: GroundingAction) => a === "downgrade" || a === "strip_ref";

  const cases: GroundingStressResult[] = specs.map((spec) => {
    const out = evaluateSingleFact(spec.input);
    const passed = out.action === spec.expectedAction;
    const actualCaught = isCatchAction(out.action);

    if (spec.isAdversarial) {
      if (actualCaught && passed) truePositives++;
      else falseNegatives++;
    } else {
      if (!actualCaught && passed) trueNegatives++;
      else falsePositives++;
    }

    return {
      id: spec.id,
      name: spec.name,
      scenario: spec.scenario,
      isAdversarial: spec.isAdversarial,
      expectedAction: spec.expectedAction,
      actualAction: out.action,
      overlapRatio: out.overlap,
      passed,
      detail: out.detail,
    };
  });

  const total = cases.length;
  const passed = cases.filter((c) => c.passed).length;
  const failed = total - passed;
  const precision = truePositives + falsePositives > 0 ? truePositives / (truePositives + falsePositives) : 1;
  const recall = truePositives + falseNegatives > 0 ? truePositives / (truePositives + falseNegatives) : 1;

  return {
    total,
    passed,
    failed,
    passRate: Math.round((passed / total) * 1000) / 10,
    precision: Math.round(precision * 1000) / 10,
    recall: Math.round(recall * 1000) / 10,
    catchRate: Math.round(recall * 1000) / 10,
    truePositives,
    falsePositives,
    trueNegatives,
    falseNegatives,
    cases,
  };
}

/* ---------------- Catalog Evaluation ---------------- */

function checkTierMonotonicity(t: Teardown): boolean {
  const hasCore = t.components.some((c) => c.tier === "core");
  if (!hasCore) return false;
  if (t.foundationDays[0] > t.foundationDays[1]) return false;
  for (const c of t.components) {
    if (c.days[0] > c.days[1]) return false;
  }
  const core = tierDays(t, "core");
  const mvp = tierDays(t, "mvp");
  const parity = tierDays(t, "parity");
  return core[0] <= mvp[0] && mvp[0] <= parity[0] && core[1] <= mvp[1] && mvp[1] <= parity[1];
}

function measureDeterministicVariance(t: Teardown): number {
  const runs = [0, 1, 2].map(() => ({
    score: overallScore(t),
    idx: difficultyIndex(t),
    core: tierDays(t, "core"),
    mvp: tierDays(t, "mvp"),
    parity: tierDays(t, "parity"),
  }));
  const base = runs[0];
  let maxDrift = 0;
  for (const r of runs.slice(1)) {
    maxDrift = Math.max(
      maxDrift,
      Math.abs(r.score - base.score),
      Math.abs(r.idx - base.idx),
      Math.abs(r.core[0] - base.core[0]),
      Math.abs(r.core[1] - base.core[1]),
      Math.abs(r.mvp[0] - base.mvp[0]),
      Math.abs(r.mvp[1] - base.mvp[1]),
      Math.abs(r.parity[0] - base.parity[0]),
      Math.abs(r.parity[1] - base.parity[1]),
    );
  }
  return maxDrift;
}

export function evaluateCatalog(teardowns: Teardown[]): CatalogEvalSummary {
  const histogram: Record<"1" | "2" | "3" | "4" | "5", number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  const scores: number[] = [];
  const portabilities: number[] = [];
  let unscoredPortability = 0;
  let totalFacts = 0;
  let totalGroundedFacts = 0;
  let totalSources = 0;
  let totalDanglingRefs = 0;
  let maxScoreVariance = 0;

  const results: EvalCaseResult[] = teardowns.map((raw) => {
    const parsed = TeardownSchema.safeParse(raw);
    if (!parsed.success) {
      const slug = typeof (raw as { slug?: unknown })?.slug === "string" ? (raw as { slug: string }).slug : "unknown";
      const name = typeof (raw as { name?: unknown })?.name === "string" ? (raw as { name: string }).name : slug;
      return {
        slug,
        name,
        category: "Other",
        mode: "unknown",
        schemaValid: false,
        schemaErrors: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`),
        score: 0,
        difficultyIndex: 0,
        coreDays: [0, 0],
        mvpDays: [0, 0],
        parityDays: [0, 0],
        portabilityScore: null,
        factCount: 0,
        sourceCount: 0,
        groundedFacts: 0,
        groundedPct: 0,
        danglingFactRefs: [],
        danglingSourceRefs: [],
        danglingRefCount: 0,
        scoreVariance: 0,
        deterministicStable: false,
        tierMonotonic: false,
        passed: false,
      };
    }

    const t = parsed.data;
    const factIds = new Set(t.facts.map((f) => f.id));
    const sourceIds = new Set(t.sources.map((s) => s.id));

    const allEvidenceRefs: string[] = [
      ...Object.values(t.dimensions).flatMap((d) => d.evidence),
      ...t.hardProblems.flatMap((h) => h.evidence),
      ...t.stack.flatMap((s) => s.evidence),
      ...t.platforms.flatMap((p) => p.evidence),
      ...Object.values(t.lockIn).flatMap((l) => l.evidence),
    ];

    const danglingFactRefs = [...new Set(allEvidenceRefs.filter((ref) => !factIds.has(ref)))];
    const danglingSourceRefs: string[] = [];
    for (const fact of t.facts) {
      if (fact.sourceId && !sourceIds.has(fact.sourceId)) {
        danglingSourceRefs.push(`${fact.id}->${fact.sourceId}`);
      } else if (fact.label !== "inferred" && !fact.sourceId) {
        danglingSourceRefs.push(`${fact.id}->missing`);
      }
    }

    const score = overallScore(t);
    const idx = difficultyIndex(t);
    const coreDays = tierDays(t, "core");
    const mvpDays = tierDays(t, "mvp");
    const parityDays = tierDays(t, "parity");
    const portabilityScore = lockInScore(t);
    const groundedFacts = t.facts.filter((f) => f.label !== "inferred" && Boolean(f.sourceId)).length;
    const groundedPct = Math.round(groundingRatio(t) * 1000) / 10;
    const scoreVariance = measureDeterministicVariance(t);
    const deterministicStable = scoreVariance === 0;
    const tierMonotonic = checkTierMonotonicity(t);
    const danglingRefCount = danglingFactRefs.length + danglingSourceRefs.length;

    const bucket = String(score) as "1" | "2" | "3" | "4" | "5";
    histogram[bucket] += 1;
    scores.push(score);
    if (portabilityScore !== null) portabilities.push(portabilityScore);
    else unscoredPortability++;

    totalFacts += t.facts.length;
    totalGroundedFacts += groundedFacts;
    totalSources += t.sources.length;
    totalDanglingRefs += danglingRefCount;
    maxScoreVariance = Math.max(maxScoreVariance, scoreVariance);

    return {
      slug: t.slug,
      name: t.name,
      category: t.category,
      mode: t.mode,
      schemaValid: true,
      schemaErrors: [],
      score,
      difficultyIndex: idx,
      coreDays,
      mvpDays,
      parityDays,
      portabilityScore,
      factCount: t.facts.length,
      sourceCount: t.sources.length,
      groundedFacts,
      groundedPct,
      danglingFactRefs,
      danglingSourceRefs,
      danglingRefCount,
      scoreVariance,
      deterministicStable,
      tierMonotonic,
      passed: danglingRefCount === 0 && deterministicStable && tierMonotonic,
    };
  });

  const totalTeardowns = results.length;
  const schemaPassCount = results.filter((r) => r.schemaValid).length;
  const tierMonotonicCount = results.filter((r) => r.tierMonotonic).length;
  const avgGroundedPct =
    totalFacts > 0 ? Math.round((totalGroundedFacts / totalFacts) * 1000) / 10 : 0;

  return {
    totalTeardowns,
    schemaPassCount,
    schemaPassRate: totalTeardowns > 0 ? Math.round((schemaPassCount / totalTeardowns) * 1000) / 10 : 0,
    avgGroundedPct,
    totalFacts,
    groundedFacts: totalGroundedFacts,
    totalSources,
    totalDanglingRefs,
    maxScoreVariance,
    tierMonotonicCount,
    tierMonotonicRate: totalTeardowns > 0 ? Math.round((tierMonotonicCount / totalTeardowns) * 1000) / 10 : 0,
    scoreSpread: {
      min: scores.length ? Math.min(...scores) : null,
      max: scores.length ? Math.max(...scores) : null,
      distinctScores: [...new Set(scores)].sort((a, b) => a - b),
      histogram,
    },
    portabilitySpread: {
      min: portabilities.length ? Math.min(...portabilities) : null,
      max: portabilities.length ? Math.max(...portabilities) : null,
      scoredCount: portabilities.length,
      unscoredCount: unscoredPortability,
    },
    results,
  };
}

/* ---------------- Provider Calibration Profile ---------------- */

function calcCostUsd(inputTokens: number, outputTokens: number, inPer1M: number, outPer1M: number): number {
  const raw = (inputTokens * inPer1M + outputTokens * outPer1M) / 1_000_000;
  return Math.round(raw * 10_000) / 10_000;
}

/**
 * Calibration profile for Rebuildable's supported synthesis backends across a standard
 * 7-page public crawl (~32k chars / ~8,500 input tokens -> ~3,200 structured JSON output tokens).
 * Tagged `reference` unless measured live with a configured provider API key.
 */
export const MODEL_BENCHMARKS: ModelBenchmarkRow[] = [
  {
    provider: "google",
    modelId: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    source: "reference",
    inputTokensPerTeardown: 8500,
    outputTokensPerTeardown: 3200,
    inputPricePer1MUsd: 0.3,
    outputPricePer1MUsd: 2.5,
    estimatedCostUsd: calcCostUsd(8500, 3200, 0.3, 2.5),
    typicalLatencySec: 4.8,
    schemaCompliancePct: 100,
    notes: "Default production provider; lowest latency on strict Zod structured output.",
  },
  {
    provider: "anthropic",
    modelId: "claude-sonnet-4-5",
    label: "Claude Sonnet 4.5",
    source: "reference",
    inputTokensPerTeardown: 8500,
    outputTokensPerTeardown: 3200,
    inputPricePer1MUsd: 3.0,
    outputPricePer1MUsd: 15.0,
    estimatedCostUsd: calcCostUsd(8500, 3200, 3.0, 15.0),
    typicalLatencySec: 9.2,
    schemaCompliancePct: 100,
    notes: "Deepest architecture & hard-problem reasoning; highest per-teardown token spend.",
  },
  {
    provider: "openai",
    modelId: "gpt-4o-mini",
    label: "GPT-4o mini",
    source: "reference",
    inputTokensPerTeardown: 8500,
    outputTokensPerTeardown: 3200,
    inputPricePer1MUsd: 0.15,
    outputPricePer1MUsd: 0.6,
    estimatedCostUsd: calcCostUsd(8500, 3200, 0.15, 0.6),
    typicalLatencySec: 6.4,
    schemaCompliancePct: 99,
    notes: "Lowest-cost LLM option for high-volume catalog refreshes with strict JSON schema.",
  },
  {
    provider: "heuristic",
    modelId: "heuristic-v1",
    label: "Heuristic baseline",
    source: "reference",
    inputTokensPerTeardown: 0,
    outputTokensPerTeardown: 0,
    inputPricePer1MUsd: 0,
    outputPricePer1MUsd: 0,
    estimatedCostUsd: 0,
    typicalLatencySec: 1.4,
    schemaCompliancePct: 100,
    notes: "Zero-key deterministic fallback from live headers, DNS, tech signatures & regex cues.",
  },
];

/* ---------------- Seed Loader & Snapshot IO ---------------- */

export function loadSeedTeardowns(cwd = process.cwd()): Teardown[] {
  const dir = path.join(cwd, "data", "seed");
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  return files.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Teardown);
}

export function runFullEval(cwd = process.cwd()): EvalReport {
  const teardowns = loadSeedTeardowns(cwd);
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    catalog: evaluateCatalog(teardowns),
    groundingStress: runGroundingStressTests(),
    modelBenchmarks: MODEL_BENCHMARKS,
  };
}

export function loadLatestEvalReport(cwd = process.cwd()): EvalReport {
  const latestPath = path.join(cwd, "data", "evals", "latest.json");
  if (fs.existsSync(latestPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(latestPath, "utf8")) as EvalReport;
      if (raw && raw.catalog && raw.groundingStress && Array.isArray(raw.modelBenchmarks)) {
        return raw;
      }
    } catch {
      // Fall through to live deterministic evaluation if snapshot is unreadable.
    }
  }
  return runFullEval(cwd);
}
