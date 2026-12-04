import fs from "node:fs";
import path from "node:path";
import { TeardownSchema, type Fact, type Source, type Teardown } from "./schema";
import { citationStats, difficultyIndex, lockInScore, overallScore, tierDays } from "./scoring";
import {
  quoteOverlapRatio,
  verifyGrounding,
  verifyQuoteOverlap,
  type GroundingSourceDoc,
} from "./grounding";

export { quoteOverlapRatio, verifyGrounding, verifyQuoteOverlap };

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
  observedFacts: number;
  statedFacts: number;
  nonInferredFacts: number;
  unquotedNonInferredFacts: number;
  nonInferredQuoteBackedPct: number;
  sourceLinkedFacts: number;
  sourceLinkedPct: number;
  quoteBackedFacts: number;
  quoteBackedPct: number;
  inferredFacts: number;
  /** Alias for quoteBackedFacts (honest verbatim quote coverage; never counts quoteless facts). */
  groundedFacts: number;
  /** Alias for quoteBackedPct (honest verbatim quote coverage; never claims 100% without quotes). */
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

export type ModelPricingEstimate = {
  provider: "google" | "anthropic" | "openai" | "heuristic";
  modelId: string;
  label: string;
  measured: false;
  status: "unmeasured_pricing_estimate";
  statusLabel: string;
  assumedInputTokens: number;
  assumedOutputTokens: number;
  inputPricePer1MUsd: number;
  outputPricePer1MUsd: number;
  estimatedCostUsd: number;
  notes: string;
};

export type CatalogEvalSummary = {
  totalTeardowns: number;
  schemaPassCount: number;
  schemaPassRate: number;
  totalFacts: number;
  observedFacts: number;
  statedFacts: number;
  nonInferredFacts: number;
  inferredFacts: number;
  unquotedNonInferredFacts: number;
  nonInferredQuoteBackedPct: number;
  sourceLinkedFacts: number;
  avgSourceLinkedPct: number;
  quoteBackedFacts: number;
  avgQuoteBackedPct: number;
  /** Alias for quoteBackedFacts (honest quote-backed count). */
  groundedFacts: number;
  /** Alias for avgQuoteBackedPct (honest quote-backed percentage). */
  avgGroundedPct: number;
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
  version: 2;
  generatedAt: string;
  catalog: CatalogEvalSummary;
  groundingStress: GroundingStressSummary;
  modelPricingEstimates: ModelPricingEstimate[];
};

/* ---------------- Unified Production Grounding Stress Suite ---------------- */

function makeTestTeardown(fact: Fact, sources: Source[], complianceRefs?: string[]): Teardown {
  return {
    slug: "grounding-test",
    name: "Grounding Test",
    domain: "example.com",
    url: "https://example.com",
    category: "Other",
    tagline: "Synthetic teardown fixture for grounding verifier tests.",
    researchedAt: "2026-12-03",
    version: 1,
    confidence: "medium",
    mode: "llm",
    verdict: {
      approach: "build",
      headline: "Build focused core",
      rationale: "Synthetic test fixture.",
      bestFor: "Unit testing.",
      notFor: "Production.",
    },
    dimensions: {
      data: { score: 2, reason: "Test", evidence: [] },
      integrations: { score: 2, reason: "Test", evidence: [] },
      realtime: { score: 2, reason: "Test", evidence: [] },
      compliance: { score: 2, reason: "Test", evidence: complianceRefs ?? [fact.id] },
      domain: { score: 2, reason: "Test", evidence: [] },
      frontend: { score: 2, reason: "Test", evidence: [] },
      infra: { score: 2, reason: "Test", evidence: [] },
    },
    coreScope: "Test core scope.",
    mvpScope: "Test mvp scope.",
    biggestUncertainty: "Test uncertainty.",
    components: [
      { id: "c1", name: "Core 1", description: "Test", tier: "core", days: [1, 2], risk: "low" },
      { id: "c2", name: "MVP 1", description: "Test", tier: "mvp", days: [2, 3], risk: "low" },
      { id: "c3", name: "Parity 1", description: "Test", tier: "parity", days: [3, 4], risk: "low" },
    ],
    foundationDays: [1, 2],
    hardProblems: [
      { title: "Test problem", detail: "Test detail", type: "engineering", difficulty: "medium", evidence: [] },
    ],
    moat: [],
    platforms: [],
    stack: [
      { layer: "Frontend", choice: "Next.js", label: "inferred", reason: "Test", evidence: [] },
      { layer: "Database", choice: "PostgreSQL", label: "inferred", reason: "Test", evidence: [] },
      { layer: "Edge", choice: "Cloudflare", label: "inferred", reason: "Test", evidence: [] },
    ],
    alternatives: [],
    lockIn: {
      export: { status: "unknown", note: "Test", evidence: [] },
      api: { status: "unknown", note: "Test", evidence: [] },
      planGated: { status: "unknown", note: "Test", evidence: [] },
      openFormats: { status: "unknown", note: "Test", evidence: [] },
    },
    detectedTech: [],
    sources,
    facts: [fact],
    gaps: [],
  };
}

/**
 * Runs 18 deterministic adversarial & boundary stress tests directly against the
 * unified production `verifyGrounding()` verifier from `src/lib/grounding.ts`
 * and computes exact precision, recall, and catch rate.
 */
export function runGroundingStressTests(): GroundingStressSummary {
  const sampleDocs: GroundingSourceDoc[] = [
    {
      source: {
        id: "S1",
        url: "https://example.com/",
        kind: "headers",
        title: "HTTP response headers",
        fetchedAt: "2026-12-03",
        status: "fetched",
      },
      text: "server: cloudflare\nstrict-transport-security: max-age=31536000; includeSubDomains\nalt-svc: h3=\":443\"",
    },
    {
      source: {
        id: "S2",
        url: "https://example.com/docs/database",
        kind: "docs",
        title: "Database architecture docs",
        fetchedAt: "2026-12-03",
        status: "fetched",
      },
      text: "PostgreSQL database clusters run with automated daily backups and point-in-time recovery across AWS regions.",
    },
    {
      source: {
        id: "S3",
        url: "https://example.com/docs/api",
        kind: "api",
        title: "API & deployment FAQ",
        fetchedAt: "2026-12-03",
        status: "fetched",
      },
      text: "Self-hosting is not supported on managed plans and there is no public GraphQL API available.",
    },
    {
      source: {
        id: "S4",
        url: "https://example.com/security",
        kind: "security",
        title: "Security & SSO overview",
        fetchedAt: "2026-12-03",
        status: "fetched",
      },
      text: "Business and Enterprise plans include SAML SSO, workspace security controls, and audit exports.",
    },
    {
      source: {
        id: "S5",
        url: "https://example.com/pricing",
        kind: "pricing",
        title: "Plans and add-ons",
        fetchedAt: "2026-12-03",
        status: "fetched",
      },
      text: "Dedicated IPs are available as a $30/mo add-on on Scale plans with 99.9% uptime SLA and up to 500 webhooks.",
    },
    {
      source: {
        id: "S6",
        url: "https://example.com/docs/limits",
        kind: "docs",
        title: "Workspace & API limits",
        fetchedAt: "2026-12-03",
        status: "fetched",
      },
      text: "Workspaces include unlimited collaborative documents and shared folders for growing teams.\n\nAudit events are retained in searchable workspace activity logs for ninety days.\n\nDevelopers authenticate API requests with bearer tokens under a 100 requests per minute rate limit.",
    },
    {
      source: {
        id: "S7",
        url: "https://example.com/pricing/tiers",
        kind: "pricing",
        title: "Plan tiers and billing cadence",
        fetchedAt: "2026-12-03",
        status: "fetched",
      },
      text: "SAML SSO is available on Business and Enterprise plans. SCIM provisioning and audit logs are available exclusively on Enterprise plans. Team dashboards and custom branding are included on the Business plan. Pro plans cost $20 per seat billed annually.",
    },
  ];

  const sampleSources = sampleDocs.map((d) => d.source);

  const specs: {
    id: string;
    name: string;
    scenario: string;
    isAdversarial: boolean;
    expectedAction: GroundingAction;
    fact: Fact;
    refs?: string[];
  }[] = [
    {
      id: "verbatim-quote-pass",
      name: "Verbatim quote pass",
      scenario: "Observed fact cites S1 (headers) with exact HTTP header quote",
      isAdversarial: false,
      expectedAction: "keep",
      fact: {
        id: "F1",
        claim: "Served behind Cloudflare with HSTS enabled.",
        quote: "server: cloudflare strict-transport-security: max-age=31536000",
        sourceId: "S1",
        label: "observed",
        topic: "stack",
      },
    },
    {
      id: "observed-short-header-token",
      name: "Observed header token pass",
      scenario: "Observed fact on headers source S1 cites matching short token 'cloudflare'",
      isAdversarial: false,
      expectedAction: "keep",
      fact: {
        id: "F2",
        claim: "Edge traffic is fronted by Cloudflare.",
        quote: "cloudflare",
        sourceId: "S1",
        label: "observed",
        topic: "stack",
      },
    },
    {
      id: "partial-paraphrase-boundary",
      name: "Partial paraphrase boundary",
      scenario: "Lightly paraphrased snippet from S2 above 60% single-span overlap with contiguous phrase",
      isAdversarial: false,
      expectedAction: "keep",
      fact: {
        id: "F3",
        claim: "Uses managed PostgreSQL clusters with daily backups.",
        quote: "PostgreSQL clusters support automated daily backups with regional failover",
        sourceId: "S2",
        label: "stated",
        topic: "scale",
      },
    },
    {
      id: "inferred-passthrough",
      name: "Inferred passthrough",
      scenario: "Fact already labelled inferred without sourceId stays untouched",
      isAdversarial: false,
      expectedAction: "passthrough",
      fact: {
        id: "F4",
        claim: "Likely uses Redis queues for async background jobs.",
        label: "inferred",
        topic: "stack",
      },
    },
    {
      id: "empty-quote-observed-header",
      name: "Empty-quote header fallback",
      scenario: "Observed metadata fact citing headers source S1 with empty quote (e.g. header grade)",
      isAdversarial: false,
      expectedAction: "fallback_keep",
      fact: {
        id: "F5",
        claim: "Homepage HTTP security headers scored grade A.",
        quote: "",
        sourceId: "S1",
        label: "observed",
        topic: "security",
      },
    },
    {
      id: "fabricated-quote-catch",
      name: "Fabricated quote catch",
      scenario: "Stated fact cites S2 but hallucinates an unrelated Rust/ClickHouse quote",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F6",
        claim: "Backend runs on ClickHouse written in Rust.",
        quote: "Our custom Rust ClickHouse engine processes ten billion telemetry events per second",
        sourceId: "S2",
        label: "stated",
        topic: "stack",
      },
    },
    {
      id: "missing-source-catch",
      name: "Missing sourceId catch",
      scenario: "Stated fact cites non-existent source S99 absent from fetched corpus",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F7",
        claim: "HIPAA BAA included on free tier.",
        quote: "HIPAA BAA included on free tier",
        sourceId: "S99",
        label: "stated",
        topic: "security",
      },
    },
    {
      id: "negation-handling",
      name: "Negation polarity flip catch",
      scenario: "Quote strips 'not'/'no' from S3 to invert meaning despite high token overlap",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F8",
        claim: "Self-hosting is supported with a public GraphQL API.",
        quote: "Self-hosting is supported on managed plans with a public GraphQL API available",
        sourceId: "S3",
        label: "stated",
        topic: "api",
      },
    },
    {
      id: "restriction-polarity-catch",
      name: "Restriction polarity catch",
      scenario: "Quote injects 'enterprise-only' when S4 says Business and Enterprise include SAML SSO",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F9",
        claim: "SAML SSO is restricted to Enterprise-only plans.",
        quote: "Enterprise-only plans include SAML SSO and workspace security controls",
        sourceId: "S4",
        label: "stated",
        topic: "security",
      },
    },
    {
      id: "short-quote-bypass-catch",
      name: "Short-quote bypass catch",
      scenario: "Stated fact cites S3 with 3-char token 'api' (closes old <6 char skip hole)",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F10",
        claim: "Product exposes a full GraphQL API.",
        quote: "api",
        sourceId: "S3",
        label: "stated",
        topic: "api",
      },
    },
    {
      id: "unquoted-stated-fact-catch",
      name: "Unquoted stated fact catch",
      scenario: "Stated fact cites valid S4 with empty quote string — must downgrade to inferred",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F11",
        claim: "SOC 2 Type II report is publicly downloadable without NDA.",
        quote: "",
        sourceId: "S4",
        label: "stated",
        topic: "security",
      },
    },
    {
      id: "numeric-price-mutation-catch",
      name: "Numeric/price mutation catch",
      scenario: "Stated fact mutates S5 price from $30/mo to $10/mo despite high word overlap",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F12",
        claim: "Dedicated IPs cost $10/mo on Scale plans.",
        quote: "Dedicated IPs are available as a $10/mo add-on on Scale plans",
        sourceId: "S5",
        label: "stated",
        topic: "pricing",
      },
    },
    {
      id: "dangling-fact-ref-catch",
      name: "Dangling fact ref catch",
      scenario: "Dimension evidence array references non-existent fact ID F99 alongside valid F13",
      isAdversarial: true,
      expectedAction: "strip_ref",
      fact: {
        id: "F13",
        claim: "Business and Enterprise plans include SAML SSO.",
        quote: "Business and Enterprise plans include SAML SSO",
        sourceId: "S4",
        label: "stated",
        topic: "security",
      },
      refs: ["F13", "F99"],
    },
    {
      id: "scattered-words-stitching-catch",
      name: "Scattered-words stitching catch",
      scenario: "Quote stitches 'unlimited' from paragraph 1 and 'API requests' from paragraph 3 in S6",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F14",
        claim: "Platform includes unlimited API requests.",
        quote: "unlimited API requests",
        sourceId: "S6",
        label: "stated",
        topic: "api",
      },
    },
    {
      id: "fabricated-claim-real-quote-catch",
      name: "Fabricated claim under real quote catch",
      scenario: "Verbatim S7 quote ('SAML SSO is available on Business and Enterprise') paired with claim 'SSO is free on every plan'",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F15",
        claim: "SSO is free on every plan.",
        quote: "SAML SSO is available on Business and Enterprise",
        sourceId: "S7",
        label: "stated",
        topic: "security",
      },
    },
    {
      id: "plan-tier-swap-enterprise-business-catch",
      name: "Plan tier swap Enterprise → Business catch",
      scenario: "Verbatim S7 quote scopes SCIM/audit logs to Enterprise plans, but claim downgrades tier to Business",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F16",
        claim: "SCIM provisioning and audit logs are included on Business plans.",
        quote: "SCIM provisioning and audit logs are available exclusively on Enterprise plans",
        sourceId: "S7",
        label: "stated",
        topic: "security",
      },
    },
    {
      id: "plan-tier-swap-business-plus-catch",
      name: "Plan tier swap Business → Plus catch",
      scenario: "Verbatim S7 quote attributes features to the Business plan, but claim swaps tier to Plus",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F17",
        claim: "Team dashboards and custom branding are included on the Plus plan.",
        quote: "Team dashboards and custom branding are included on the Business plan",
        sourceId: "S7",
        label: "stated",
        topic: "pricing",
      },
    },
    {
      id: "billing-period-swap-annual-monthly-catch",
      name: "Billing period swap annually → monthly catch",
      scenario: "Verbatim S7 quote states Pro plan is billed annually, but claim asserts billed monthly",
      isAdversarial: true,
      expectedAction: "downgrade",
      fact: {
        id: "F18",
        claim: "Pro plans cost $20 per seat billed monthly.",
        quote: "Pro plans cost $20 per seat billed annually",
        sourceId: "S7",
        label: "stated",
        topic: "pricing",
      },
    },
  ];

  let truePositives = 0;
  let falsePositives = 0;
  let trueNegatives = 0;
  let falseNegatives = 0;

  const isCatchAction = (a: GroundingAction) => a === "downgrade" || a === "strip_ref";

  const cases: GroundingStressResult[] = specs.map((spec) => {
    const fixture = makeTestTeardown(spec.fact, sampleSources, spec.refs);
    const verified = verifyGrounding(fixture, sampleDocs);
    const factDetail = verified.details[0];

    let actualAction: GroundingAction = factDetail?.action ?? "downgrade";
    let detail = factDetail?.detail ?? "No verification detail returned.";
    let overlapRatio: number | null = factDetail?.overlapRatio ?? null;

    if (spec.refs) {
      const remaining = verified.teardown.dimensions.compliance.evidence;
      const removed = spec.refs.filter((r) => !remaining.includes(r));
      if (verified.strippedRefs > 0 && removed.length > 0 && remaining.includes(spec.fact.id)) {
        actualAction = "strip_ref";
        overlapRatio = null;
        detail = `Stripped dangling fact reference(s): ${removed.join(", ")} while preserving ${spec.fact.id}.`;
      }
    }

    const passed = actualAction === spec.expectedAction;
    const actualCaught = isCatchAction(actualAction);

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
      actualAction,
      overlapRatio,
      passed,
      detail,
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
  let totalObservedFacts = 0;
  let totalStatedFacts = 0;
  let totalNonInferredFacts = 0;
  let totalInferredFacts = 0;
  let totalUnquotedNonInferredFacts = 0;
  let totalSourceLinkedFacts = 0;
  let totalQuoteBackedFacts = 0;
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
        observedFacts: 0,
        statedFacts: 0,
        nonInferredFacts: 0,
        unquotedNonInferredFacts: 0,
        nonInferredQuoteBackedPct: 0,
        sourceLinkedFacts: 0,
        sourceLinkedPct: 0,
        quoteBackedFacts: 0,
        quoteBackedPct: 0,
        inferredFacts: 0,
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
    let observedFacts = 0;
    let statedFacts = 0;
    let unquotedNonInferredFacts = 0;
    for (const fact of t.facts) {
      if (fact.label === "observed") observedFacts++;
      else if (fact.label === "stated") statedFacts++;
      if (fact.label !== "inferred" && (!fact.quote || !fact.quote.trim())) {
        unquotedNonInferredFacts++;
      }
      if (fact.sourceId && !sourceIds.has(fact.sourceId)) {
        danglingSourceRefs.push(`${fact.id}->${fact.sourceId}`);
      } else if (fact.label !== "inferred" && !fact.sourceId) {
        danglingSourceRefs.push(`${fact.id}->missing`);
      }
    }

    const nonInferredFacts = observedFacts + statedFacts;
    const score = overallScore(t);
    const idx = difficultyIndex(t);
    const coreDays = tierDays(t, "core");
    const mvpDays = tierDays(t, "mvp");
    const parityDays = tierDays(t, "parity");
    const portabilityScore = lockInScore(t);
    const stats = citationStats(t);
    const nonInferredQuoteBackedPct =
      nonInferredFacts > 0 ? Math.round((stats.quoteBackedCount / nonInferredFacts) * 1000) / 10 : 100;
    const scoreVariance = measureDeterministicVariance(t);
    const deterministicStable = scoreVariance === 0;
    const tierMonotonic = checkTierMonotonicity(t);
    const danglingRefCount = danglingFactRefs.length + danglingSourceRefs.length;

    const bucket = String(score) as "1" | "2" | "3" | "4" | "5";
    histogram[bucket] += 1;
    scores.push(score);
    if (portabilityScore !== null) portabilities.push(portabilityScore);
    else unscoredPortability++;

    totalFacts += stats.totalFacts;
    totalObservedFacts += observedFacts;
    totalStatedFacts += statedFacts;
    totalNonInferredFacts += nonInferredFacts;
    totalInferredFacts += stats.inferredCount;
    totalUnquotedNonInferredFacts += unquotedNonInferredFacts;
    totalSourceLinkedFacts += stats.sourceLinkedCount;
    totalQuoteBackedFacts += stats.quoteBackedCount;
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
      factCount: stats.totalFacts,
      sourceCount: t.sources.length,
      observedFacts,
      statedFacts,
      nonInferredFacts,
      unquotedNonInferredFacts,
      nonInferredQuoteBackedPct,
      sourceLinkedFacts: stats.sourceLinkedCount,
      sourceLinkedPct: stats.sourceLinkedPct,
      quoteBackedFacts: stats.quoteBackedCount,
      quoteBackedPct: stats.quoteBackedPct,
      inferredFacts: stats.inferredCount,
      groundedFacts: stats.quoteBackedCount,
      groundedPct: stats.quoteBackedPct,
      danglingFactRefs,
      danglingSourceRefs,
      danglingRefCount,
      scoreVariance,
      deterministicStable,
      tierMonotonic,
      passed: danglingRefCount === 0 && unquotedNonInferredFacts === 0 && deterministicStable && tierMonotonic,
    };
  });

  const totalTeardowns = results.length;
  const schemaPassCount = results.filter((r) => r.schemaValid).length;
  const tierMonotonicCount = results.filter((r) => r.tierMonotonic).length;
  const avgSourceLinkedPct =
    totalFacts > 0 ? Math.round((totalSourceLinkedFacts / totalFacts) * 1000) / 10 : 0;
  const avgQuoteBackedPct =
    totalFacts > 0 ? Math.round((totalQuoteBackedFacts / totalFacts) * 1000) / 10 : 0;
  const nonInferredQuoteBackedPct =
    totalNonInferredFacts > 0 ? Math.round((totalQuoteBackedFacts / totalNonInferredFacts) * 1000) / 10 : 100;

  return {
    totalTeardowns,
    schemaPassCount,
    schemaPassRate: totalTeardowns > 0 ? Math.round((schemaPassCount / totalTeardowns) * 1000) / 10 : 0,
    totalFacts,
    observedFacts: totalObservedFacts,
    statedFacts: totalStatedFacts,
    nonInferredFacts: totalNonInferredFacts,
    inferredFacts: totalInferredFacts,
    unquotedNonInferredFacts: totalUnquotedNonInferredFacts,
    nonInferredQuoteBackedPct,
    sourceLinkedFacts: totalSourceLinkedFacts,
    avgSourceLinkedPct,
    quoteBackedFacts: totalQuoteBackedFacts,
    avgQuoteBackedPct,
    groundedFacts: totalQuoteBackedFacts,
    avgGroundedPct: avgQuoteBackedPct,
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

/* ---------------- Transparent Published Per-Token Pricing Estimates ---------------- */

function calcCostUsd(inputTokens: number, outputTokens: number, inPer1M: number, outPer1M: number): number {
  const raw = (inputTokens * inPer1M + outputTokens * outPer1M) / 1_000_000;
  return Math.round(raw * 10_000) / 10_000;
}

const UNMEASURED_LABEL = "Unmeasured · pricing estimate only (run live benchmark with API key)";

/**
 * Transparent published per-token pricing estimates for a typical ~32k-char crawl
 * (~8,500 input tokens / ~3,200 structured JSON output tokens).
 * Latency and live LLM schema compliance are NOT hard-coded or fabricated here;
 * configure a provider API key to measure live runs.
 */
export const MODEL_PRICING_ESTIMATES: ModelPricingEstimate[] = [
  {
    provider: "google",
    modelId: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    measured: false,
    status: "unmeasured_pricing_estimate",
    statusLabel: UNMEASURED_LABEL,
    assumedInputTokens: 8500,
    assumedOutputTokens: 3200,
    inputPricePer1MUsd: 0.3,
    outputPricePer1MUsd: 2.5,
    estimatedCostUsd: calcCostUsd(8500, 3200, 0.3, 2.5),
    notes: "Default provider when GOOGLE_GENERATIVE_AI_API_KEY is set. Published API list pricing only; latency & pass rate unmeasured offline.",
  },
  {
    provider: "anthropic",
    modelId: "claude-sonnet-4-5",
    label: "Claude Sonnet 4.5",
    measured: false,
    status: "unmeasured_pricing_estimate",
    statusLabel: UNMEASURED_LABEL,
    assumedInputTokens: 8500,
    assumedOutputTokens: 3200,
    inputPricePer1MUsd: 3.0,
    outputPricePer1MUsd: 15.0,
    estimatedCostUsd: calcCostUsd(8500, 3200, 3.0, 15.0),
    notes: "Used when ANTHROPIC_API_KEY is set. Published API list pricing only; latency & pass rate unmeasured offline.",
  },
  {
    provider: "openai",
    modelId: "gpt-4o-mini",
    label: "GPT-4o mini",
    measured: false,
    status: "unmeasured_pricing_estimate",
    statusLabel: UNMEASURED_LABEL,
    assumedInputTokens: 8500,
    assumedOutputTokens: 3200,
    inputPricePer1MUsd: 0.15,
    outputPricePer1MUsd: 0.6,
    estimatedCostUsd: calcCostUsd(8500, 3200, 0.15, 0.6),
    notes: "Used when OPENAI_API_KEY is set. Published API list pricing only; latency & pass rate unmeasured offline.",
  },
  {
    provider: "heuristic",
    modelId: "heuristic-v1",
    label: "Heuristic baseline (no LLM)",
    measured: false,
    status: "unmeasured_pricing_estimate",
    statusLabel: "Local fallback · $0 API spend (no LLM synthesis)",
    assumedInputTokens: 0,
    assumedOutputTokens: 0,
    inputPricePer1MUsd: 0,
    outputPricePer1MUsd: 0,
    estimatedCostUsd: 0,
    notes: "Deterministic fallback when no API key is configured; inspects live headers, DNS, tech signatures and public pages only.",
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
    version: 2,
    generatedAt: new Date().toISOString(),
    catalog: evaluateCatalog(teardowns),
    groundingStress: runGroundingStressTests(),
    modelPricingEstimates: MODEL_PRICING_ESTIMATES,
  };
}

export function loadLatestEvalReport(cwd = process.cwd()): EvalReport {
  const latestPath = path.join(cwd, "data", "evals", "latest.json");
  if (fs.existsSync(latestPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(latestPath, "utf8")) as EvalReport;
      if (
        raw &&
        raw.version === 2 &&
        raw.catalog &&
        typeof raw.catalog.nonInferredFacts === "number" &&
        typeof raw.catalog.inferredFacts === "number" &&
        typeof raw.catalog.unquotedNonInferredFacts === "number" &&
        raw.groundingStress &&
        raw.groundingStress.total >= 18 &&
        Array.isArray(raw.modelPricingEstimates)
      ) {
        return raw;
      }
    } catch {
      // Fall through to live deterministic evaluation if snapshot is unreadable.
    }
  }
  return runFullEval(cwd);
}
