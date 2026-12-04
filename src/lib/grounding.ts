import type { Fact, Source, Teardown } from "./schema";

/**
 * Single unified citation grounding verifier used by both the live generation
 * pipeline (`engine.ts`) and the deterministic evaluation harness (`evals.ts`).
 *
 * Rules enforced:
 * 1. Every non-inferred fact must reference a real fetched `sourceId` in the corpus.
 * 2. `stated` facts MUST include a non-empty verbatim quote (>= 12 chars and >= 2
 *    meaningful tokens) — no short-quote auto-pass bypasses (e.g. "api", "Next.js").
 * 3. `observed` facts on `headers`/`dns` sources may use short tokens ONLY when that
 *    token matches the cited source text, or empty quotes for metadata-only summaries
 *    (e.g. security header grades). All other `observed` facts require verified quotes.
 * 4. Single-span continuity: non-exact quotes must achieve >= 60% meaningful token
 *    overlap (>= 75% for short <= 3-token quotes) AND a contiguous 2-word phrase match
 *    (or >= 75% overlap) within ONE contiguous source clause or <= 240-char sliding
 *    window — blocking scattered-words stitching across distant sentences/paragraphs.
 * 5. Numeric, price, percentage, plan/tier entity, billing cadence, negation polarity,
 *    and restriction polarity in a quote must all match the same contiguous source span.
 * 6. Claim-to-quote entailment & entity guard: `fact.claim` is verified against
 *    `fact.quote` (or `quote` + `sourceText` for observed header/DNS facts) for:
 *    - Plan/tier entities (`free`, `hobby`, `starter`, `plus`, `pro`, `team`, `business`,
 *      `scale`, `enterprise`, `personal`, `standard`, `growth`, `organization`,
 *      `unlimited`, `every plan`, `all plans`)
 *    - Billing periods (`monthly`, `annual`, `quarterly`, `weekly`)
 *    - Numeric/price tokens
 *    - Negation & restriction/universal polarity
 *    - Minimum >= 30% meaningful claim-to-quote token overlap for `stated` facts
 * 7. Dangling fact references are stripped from dimensions, bottlenecks, platforms,
 *    stack layers, and lock-in signals; stack layers left without grounded facts
 *    are downgraded to `inferred`.
 */

export type GroundingSourceDoc = {
  source: Source;
  text: string;
};

export type QuoteFailureReason =
  | "empty_quote"
  | "quote_too_short"
  | "empty_source"
  | "numeric_mismatch"
  | "tier_mismatch"
  | "billing_mismatch"
  | "negation_mismatch"
  | "restriction_mismatch"
  | "low_overlap"
  | "single_span_mismatch"
  | "no_contiguous_match";

export type ClaimFailureReason =
  | "claim_tier_mismatch"
  | "claim_billing_mismatch"
  | "claim_numeric_mismatch"
  | "claim_negation_mismatch"
  | "claim_restriction_mismatch"
  | "claim_quote_mismatch";

export type QuoteVerificationResult = {
  ok: boolean;
  overlapRatio: number;
  bestSpanOverlap: number;
  exactMatch: boolean;
  reason?: QuoteFailureReason;
  detail: string;
};

export type ClaimVerificationResult = {
  ok: boolean;
  overlapRatio: number;
  reason?: ClaimFailureReason;
  detail: string;
};

export type FactVerificationAction = "keep" | "downgrade" | "passthrough" | "fallback_keep";

export type FactVerificationDetail = {
  factId: string;
  originalLabel: Fact["label"];
  finalLabel: Fact["label"];
  action: FactVerificationAction;
  overlapRatio: number | null;
  reason?: string;
  detail: string;
};

export type VerifyGroundingResult = {
  teardown: Teardown;
  downgraded: number;
  strippedRefs: number;
  details: FactVerificationDetail[];
};

export type BillingPeriod = "monthly" | "annual" | "quarterly" | "weekly";

const MIN_STATED_QUOTE_CHARS = 12;
const MIN_MEANINGFUL_TOKENS = 2;
const MIN_OVERLAP_RATIO = 0.55;
const MIN_SINGLE_SPAN_OVERLAP = 0.6;
const MIN_SHORT_QUOTE_SPAN_OVERLAP = 0.75;
const MAX_SPAN_CHARS = 240;
const SPAN_WINDOW_STEP_CHARS = 60;
const MIN_CLAIM_QUOTE_OVERLAP = 0.3;

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "are",
  "was",
  "were",
  "has",
  "have",
  "had",
  "its",
  "our",
  "your",
  "their",
  "into",
  "over",
  "also",
  "such",
  "than",
  "then",
  "them",
  "they",
  "when",
  "where",
  "which",
  "while",
  "who",
  "about",
  "there",
  "here",
  "been",
  "being",
]);

const NEGATION_RE =
  /\b(no|not|never|none|without|cannot|can't|couldn't|doesn't|don't|didn't|isn't|aren't|wasn't|weren't|won't|wouldn't|unavailable|unsupported|disabled|prohibited|forbidden|lacks?|missing)\b/i;

const RESTRICTION_RE =
  /\b(only|except|exclusively|solely|restricted\s+to|limited\s+to|enterprise-only|paid-only|pro-only|business-only)\b/i;

const PAID_OR_RESTRICTED_TIER_RE =
  /\b(paid|starter|plus|pro|teams?|business(?:es)?|scale|enterprises?|growth|organi[sz]ations?)\b/i;

const PLAN_TIER_PATTERNS: { key: string; re: RegExp }[] = [
  { key: "all_plans", re: /\b(?:every\s+plan|all\s+plans|every\s+tier|all\s+tiers|any\s+plan)\b/i },
  { key: "free", re: /\bfree\b/i },
  { key: "hobby", re: /\bhobby\b/i },
  { key: "starter", re: /\bstarter\b/i },
  { key: "plus", re: /\bplus\b/i },
  { key: "pro", re: /\bpro\b/i },
  { key: "team", re: /\bteams?\b/i },
  { key: "business", re: /\bbusiness(?:es)?\b/i },
  { key: "scale", re: /\bscale\b/i },
  { key: "enterprise", re: /\benterprises?\b/i },
  { key: "personal", re: /\bpersonal\b/i },
  { key: "standard", re: /\bstandard\b/i },
  { key: "growth", re: /\bgrowth\b/i },
  { key: "organization", re: /\borgani[sz]ations?\b/i },
  { key: "unlimited", re: /\bunlimited\b/i },
];

const BILLING_PERIOD_PATTERNS: { key: BillingPeriod; re: RegExp }[] = [
  { key: "monthly", re: /\b(?:monthly|per\s+month|a\s+month|each\s+month)\b|\/\s*mo(?:nth)?\b/i },
  { key: "annual", re: /\b(?:annually|annual|yearly|per\s+year|a\s+year|each\s+year)\b|\/\s*(?:yr|year)\b/i },
  { key: "quarterly", re: /\b(?:quarterly|per\s+quarter|every\s+quarter)\b|\/\s*(?:qtr|quarter)\b/i },
  { key: "weekly", re: /\b(?:weekly|per\s+week|a\s+week)\b|\/\s*(?:wk|week)\b/i },
];

const NUMERIC_TOKEN_RE = /(?:[$€£¥]\s*)?\d+(?:,\d{3})*(?:\.\d+)?%?/g;

function normalizeWhitespace(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function normalizeForWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Meaningful lexical tokens (>= 3 alphanumeric chars, excluding common stopwords). */
export function tokenizeMeaningful(text: string): string[] {
  const norm = normalizeForWords(text);
  if (!norm) return [];
  return norm.split(" ").filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

function normalizeNumericToken(raw: string): string {
  const compact = raw.replace(/\s+/g, "").replace(/,/g, "");
  const prefix = /^[$€£¥]/.test(compact) ? compact[0] : "";
  const suffix = compact.endsWith("%") ? "%" : "";
  const core = compact.slice(prefix.length, suffix ? -1 : undefined);
  const num = Number(core);
  const normalizedNum = Number.isFinite(num) ? String(num) : core;
  return `${prefix}${normalizedNum}${suffix}`;
}

/** Extracts normalized numbers, prices, and percentages (e.g. `$30`, `99.9%`, `500`). */
export function extractNumericTokens(text: string): string[] {
  const matches = text.match(NUMERIC_TOKEN_RE);
  if (!matches) return [];
  return [...new Set(matches.map(normalizeNumericToken))];
}

/** Extracts normalized plan/tier/quantifier entities asserted in a claim or quote. */
export function extractPlanTierEntities(text: string): string[] {
  const found: string[] = [];
  for (const { key, re } of PLAN_TIER_PATTERNS) {
    if (re.test(text)) found.push(key);
  }
  return found;
}

/** Extracts normalized billing cadences (`monthly`, `annual`, `quarterly`, `weekly`). */
export function extractBillingPeriods(text: string): BillingPeriod[] {
  const found: BillingPeriod[] = [];
  for (const { key, re } of BILLING_PERIOD_PATTERNS) {
    if (re.test(text)) found.push(key);
  }
  return found;
}

function checkNumericFidelity(subject: string, reference: string): { ok: boolean; missing: string[] } {
  const subjectNums = extractNumericTokens(subject);
  if (subjectNums.length === 0) return { ok: true, missing: [] };
  const refNums = new Set(extractNumericTokens(reference));
  const missing = subjectNums.filter((n) => !refNums.has(n));
  return { ok: missing.length === 0, missing };
}

function checkPlanTierFidelity(subject: string, reference: string): { ok: boolean; missing: string[] } {
  const subjectTiers = extractPlanTierEntities(subject);
  if (subjectTiers.length === 0) return { ok: true, missing: [] };
  const refTiers = new Set(extractPlanTierEntities(reference));
  const missing = subjectTiers.filter((t) => !refTiers.has(t));
  return { ok: missing.length === 0, missing };
}

function checkBillingPeriodFidelity(subject: string, reference: string): { ok: boolean; missing: BillingPeriod[] } {
  const subjectPeriods = extractBillingPeriods(subject);
  if (subjectPeriods.length === 0) return { ok: true, missing: [] };
  const refPeriods = new Set(extractBillingPeriods(reference));
  const missing = subjectPeriods.filter((p) => !refPeriods.has(p));
  return { ok: missing.length === 0, missing };
}

function splitClauses(sourceText: string): string[] {
  const sentences = sourceText
    .split(/[.!?\n;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const clauses: string[] = [];
  for (const sentence of sentences) {
    const parts = sentence
      .split(/,\s+(?=(?:while|whereas|but|however)\b)/i)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    clauses.push(...parts);
  }
  return clauses.length > 0 ? clauses : [sourceText.trim()];
}

/**
 * Generates single contiguous candidate spans from `sourceText`:
 * every individual clause/sentence, plus overlapping <= `maxSpanChars`
 * word-aligned sliding windows for any long unpunctuated clause.
 * Never merges across sentence or paragraph breaks.
 */
function buildCandidateSpans(sourceText: string, maxSpanChars = MAX_SPAN_CHARS): string[] {
  const clauses = splitClauses(sourceText);
  const spans: string[] = [];

  for (const clause of clauses) {
    const norm = normalizeWhitespace(clause);
    if (!norm) continue;
    if (norm.length <= maxSpanChars) {
      spans.push(norm);
      continue;
    }

    const words = norm.split(" ");
    let startIdx = 0;
    while (startIdx < words.length) {
      let endIdx = startIdx;
      let len = 0;
      while (endIdx < words.length) {
        const nextLen = len === 0 ? words[endIdx].length : len + 1 + words[endIdx].length;
        if (nextLen > maxSpanChars && endIdx > startIdx) break;
        len = nextLen;
        endIdx++;
      }
      spans.push(words.slice(startIdx, endIdx).join(" "));
      if (endIdx >= words.length) break;

      let stepped = 0;
      let nextStart = startIdx + 1;
      while (nextStart < endIdx && stepped < SPAN_WINDOW_STEP_CHARS) {
        stepped += words[nextStart - 1].length + 1;
        nextStart++;
      }
      startIdx = Math.max(startIdx + 1, nextStart - 1);
    }
  }

  return spans.length > 0 ? spans : [normalizeWhitespace(sourceText)];
}

function hasContiguousBigram(quote: string, sourceText: string): boolean {
  const qWords = normalizeForWords(quote)
    .split(" ")
    .filter((w) => w.length >= 2);
  if (qWords.length < 2) return false;
  const normSrc = ` ${normalizeForWords(sourceText)} `;
  for (let i = 0; i < qWords.length - 1; i++) {
    const bigram = ` ${qWords[i]} ${qWords[i + 1]} `;
    if (normSrc.includes(bigram)) return true;
  }
  return false;
}

/** Meaningful token overlap ratio between a quote and source text (0..1). */
export function quoteOverlapRatio(quote: string, sourceText: string): number {
  const src = sourceText.toLowerCase();
  const tokens = tokenizeMeaningful(quote);
  if (tokens.length === 0 || src.trim().length === 0) return 0;
  const srcWords = new Set(normalizeForWords(sourceText).split(" ").filter(Boolean));
  const hits = tokens.filter((w) => srcWords.has(w) || src.includes(w)).length;
  return hits / tokens.length;
}

/** Meaningful token overlap ratio between a claim and its supporting quote (0..1). */
function claimToQuoteOverlapRatio(claim: string, quote: string): number {
  const tokens = tokenizeMeaningful(claim);
  if (tokens.length === 0 || !quote.trim()) return 0;
  const normQ = quote.toLowerCase();
  const quoteWords = normalizeForWords(quote).split(" ").filter(Boolean);
  const quoteWordSet = new Set(quoteWords);
  const hits = tokens.filter((w) => {
    if (quoteWordSet.has(w) || normQ.includes(w)) return true;
    if (w.length >= 4) {
      const stem = w.endsWith("s") ? w.slice(0, -1) : w;
      if (stem.length >= 4 && (quoteWordSet.has(stem) || normQ.includes(stem))) return true;
      if (quoteWords.some((qw) => qw.length >= 4 && w.startsWith(qw))) return true;
    }
    return false;
  }).length;
  return hits / tokens.length;
}

/** Checks whether a short observed token (e.g. header/DNS tech name) appears verbatim in source text. */
function matchesObservedToken(shortQuote: string, sourceText: string): boolean {
  const clean = shortQuote.trim();
  if (clean.length < 2 || !sourceText.trim()) return false;
  const numCheck = checkNumericFidelity(clean, sourceText);
  if (!numCheck.ok) return false;
  const normQ = clean.toLowerCase();
  const normS = sourceText.toLowerCase();
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(normQ)}([^a-z0-9]|$)`, "i");
  return re.test(normS);
}

/**
 * Verifies that `claim` is faithfully entailed by `quote` (and `sourceText` for
 * `observed` header/DNS metadata facts), blocking fabricated claims pasted over
 * unrelated real quotes, plan/tier swaps, billing cadence swaps, numeric mutations,
 * and negation/restriction inversions.
 */
export function verifyClaimAgainstQuote(
  claim: string,
  quote: string,
  options?: { label?: "stated" | "observed"; sourceText?: string },
): ClaimVerificationResult {
  const cleanClaim = claim.trim();
  const cleanQuote = quote.trim();
  const isObserved = options?.label === "observed";
  const referenceText =
    isObserved && options?.sourceText
      ? cleanQuote
        ? `${cleanQuote}\n${options.sourceText}`
        : options.sourceText
      : cleanQuote;

  const overlapRatio = Math.round(claimToQuoteOverlapRatio(cleanClaim, cleanQuote || referenceText) * 1000) / 1000;

  // 1. Plan/tier entity guard: every tier asserted in claim must appear in quote/reference.
  const tierCheck = checkPlanTierFidelity(cleanClaim, referenceText);
  if (!tierCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      reason: "claim_tier_mismatch",
      detail: `Claim asserts plan/tier (${tierCheck.missing.join(", ")}) absent from cited quote.`,
    };
  }

  // 2. Billing period guard: normalized cadence in claim must match quote/reference.
  const billingCheck = checkBillingPeriodFidelity(cleanClaim, referenceText);
  if (!billingCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      reason: "claim_billing_mismatch",
      detail: `Claim asserts billing cadence (${billingCheck.missing.join(", ")}) not supported by cited quote.`,
    };
  }

  // 3. Numeric/price fidelity: every number/price in claim must appear in quote/reference.
  const numCheck = checkNumericFidelity(cleanClaim, referenceText);
  if (!numCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      reason: "claim_numeric_mismatch",
      detail: `Claim includes numeric/price token (${numCheck.missing.join(", ")}) absent from cited quote.`,
    };
  }

  // 4. Negation & restriction polarity between claim and quote.
  if (cleanQuote) {
    if (NEGATION_RE.test(cleanClaim) !== NEGATION_RE.test(cleanQuote)) {
      return {
        ok: false,
        overlapRatio,
        reason: "claim_negation_mismatch",
        detail: "Negation polarity mismatch between claim and cited quote.",
      };
    }

    const claimTiers = extractPlanTierEntities(cleanClaim);
    const quoteTiers = new Set(extractPlanTierEntities(cleanQuote));
    const claimAssertsUniversalOrFree = claimTiers.includes("free") || claimTiers.includes("all_plans");
    const quoteIsRestrictedOrPaid =
      (RESTRICTION_RE.test(cleanQuote) || PAID_OR_RESTRICTED_TIER_RE.test(cleanQuote)) &&
      !quoteTiers.has("free") &&
      !quoteTiers.has("all_plans");

    if (claimAssertsUniversalOrFree && quoteIsRestrictedOrPaid) {
      return {
        ok: false,
        overlapRatio,
        reason: "claim_restriction_mismatch",
        detail: "Claim asserts free/all-plans availability over a restricted or paid-tier quote.",
      };
    }

    if (!isObserved && RESTRICTION_RE.test(cleanClaim) !== RESTRICTION_RE.test(cleanQuote)) {
      return {
        ok: false,
        overlapRatio,
        reason: "claim_restriction_mismatch",
        detail: "Restriction/exclusivity polarity mismatch between claim and cited quote.",
      };
    }
  }

  // 5. Minimum meaningful claim-to-quote lexical overlap for stated facts.
  if (!isObserved) {
    const claimTokens = tokenizeMeaningful(cleanClaim);
    if (claimTokens.length > 0 && overlapRatio < MIN_CLAIM_QUOTE_OVERLAP) {
      return {
        ok: false,
        overlapRatio,
        reason: "claim_quote_mismatch",
        detail: `Claim-to-quote overlap ${(overlapRatio * 100).toFixed(0)}% is below ${(MIN_CLAIM_QUOTE_OVERLAP * 100).toFixed(0)}% threshold.`,
      };
    }
  }

  return {
    ok: true,
    overlapRatio,
    detail: `Claim verified against quote (${(overlapRatio * 100).toFixed(0)}% lexical overlap).`,
  };
}

/**
 * Detailed verifier for verbatim/lightly-paraphrased quotes against cited source text.
 */
export function verifyQuoteDetailed(quote: string, sourceText: string): QuoteVerificationResult {
  const cleanQuote = quote.trim();
  const cleanSource = sourceText.trim();

  if (!cleanQuote) {
    return {
      ok: false,
      overlapRatio: 0,
      bestSpanOverlap: 0,
      exactMatch: false,
      reason: "empty_quote",
      detail: "Missing verbatim quote.",
    };
  }
  if (!cleanSource) {
    return {
      ok: false,
      overlapRatio: 0,
      bestSpanOverlap: 0,
      exactMatch: false,
      reason: "empty_source",
      detail: "Cited source text is empty.",
    };
  }

  const tokens = tokenizeMeaningful(cleanQuote);
  if (cleanQuote.length < MIN_STATED_QUOTE_CHARS || tokens.length < MIN_MEANINGFUL_TOKENS) {
    return {
      ok: false,
      overlapRatio: Math.round(quoteOverlapRatio(cleanQuote, cleanSource) * 1000) / 1000,
      bestSpanOverlap: 0,
      exactMatch: false,
      reason: "quote_too_short",
      detail: `Quote too short (${cleanQuote.length} chars, ${tokens.length} meaningful token${tokens.length === 1 ? "" : "s"}); minimum ${MIN_STATED_QUOTE_CHARS} chars and ${MIN_MEANINGFUL_TOKENS} meaningful tokens required.`,
    };
  }

  const globalNumCheck = checkNumericFidelity(cleanQuote, cleanSource);
  const overlapRatio = Math.round(quoteOverlapRatio(cleanQuote, cleanSource) * 1000) / 1000;
  if (!globalNumCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap: 0,
      exactMatch: false,
      reason: "numeric_mismatch",
      detail: `Numeric/price claim (${globalNumCheck.missing.join(", ")}) not found in cited source.`,
    };
  }

  const normQuote = normalizeWhitespace(cleanQuote);
  const normSource = normalizeWhitespace(cleanSource);
  const exactMatch = normSource.includes(normQuote);

  const clauses = splitClauses(cleanSource);

  if (exactMatch) {
    const enclosing = clauses.find((c) => normalizeWhitespace(c).includes(normQuote));
    let exactSpan: string;
    if (enclosing) {
      exactSpan = normalizeWhitespace(enclosing);
    } else {
      const matchIdx = normSource.indexOf(normQuote);
      const lo = Math.max(0, matchIdx - 40);
      const hi = Math.min(normSource.length, matchIdx + normQuote.length + 40);
      exactSpan = normSource.slice(lo, hi);
    }

    if (NEGATION_RE.test(normQuote) !== NEGATION_RE.test(exactSpan)) {
      return {
        ok: false,
        overlapRatio,
        bestSpanOverlap: 1,
        exactMatch: true,
        reason: "negation_mismatch",
        detail: `Negation polarity mismatch against cited clause despite ${(overlapRatio * 100).toFixed(0)}% token overlap.`,
      };
    }

    if (RESTRICTION_RE.test(normQuote) !== RESTRICTION_RE.test(exactSpan)) {
      return {
        ok: false,
        overlapRatio,
        bestSpanOverlap: 1,
        exactMatch: true,
        reason: "restriction_mismatch",
        detail: `Restriction/exclusivity polarity mismatch ("only"/"enterprise-only"/"except") against cited clause.`,
      };
    }

    return {
      ok: true,
      overlapRatio: 1,
      bestSpanOverlap: 1,
      exactMatch: true,
      detail: "Exact normalized quote match verified against cited source.",
    };
  }

  // Non-exact quotes must satisfy single-span continuity within ONE clause or <= 240-char window.
  const maxSpanChars = Math.max(MAX_SPAN_CHARS, Math.min(480, Math.ceil(normQuote.length * 1.6)));
  const candidateSpans = buildCandidateSpans(cleanSource, maxSpanChars);
  const requiredSpanOverlap = tokens.length <= 3 ? MIN_SHORT_QUOTE_SPAN_OVERLAP : MIN_SINGLE_SPAN_OVERLAP;

  type SpanEval = {
    span: string;
    overlap: number;
    numCheck: { ok: boolean; missing: string[] };
    tierCheck: { ok: boolean; missing: string[] };
    billingCheck: { ok: boolean; missing: BillingPeriod[] };
    negOk: boolean;
    restrOk: boolean;
    contiguous: boolean;
    passes: boolean;
  };

  let bestPassing: SpanEval | null = null;
  let bestOverall: SpanEval | null = null;

  for (const span of candidateSpans) {
    const spanOverlap = Math.round(quoteOverlapRatio(cleanQuote, span) * 1000) / 1000;
    const numCheck = checkNumericFidelity(cleanQuote, span);
    const tierCheck = checkPlanTierFidelity(cleanQuote, span);
    const billingCheck = checkBillingPeriodFidelity(cleanQuote, span);
    const negOk = NEGATION_RE.test(normQuote) === NEGATION_RE.test(span);
    const restrOk = RESTRICTION_RE.test(normQuote) === RESTRICTION_RE.test(span);
    const contiguous = hasContiguousBigram(cleanQuote, span);
    const passes =
      spanOverlap >= requiredSpanOverlap &&
      numCheck.ok &&
      tierCheck.ok &&
      billingCheck.ok &&
      negOk &&
      restrOk &&
      (contiguous || spanOverlap >= 0.75);

    const evaluated: SpanEval = {
      span,
      overlap: spanOverlap,
      numCheck,
      tierCheck,
      billingCheck,
      negOk,
      restrOk,
      contiguous,
      passes,
    };

    if (passes && (!bestPassing || evaluated.overlap > bestPassing.overlap)) {
      bestPassing = evaluated;
    }
    if (!bestOverall || evaluated.overlap > bestOverall.overlap) {
      bestOverall = evaluated;
    }
  }

  if (bestPassing) {
    return {
      ok: true,
      overlapRatio,
      bestSpanOverlap: bestPassing.overlap,
      exactMatch: false,
      detail: `Verified with ${(bestPassing.overlap * 100).toFixed(0)}% single-span token overlap${bestPassing.contiguous ? " and contiguous phrase match" : ""}.`,
    };
  }

  const best = bestOverall!;
  const bestSpanOverlap = best.overlap;

  if (!best.negOk && bestSpanOverlap >= 0.5) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "negation_mismatch",
      detail: `Negation polarity mismatch against cited clause despite ${(overlapRatio * 100).toFixed(0)}% token overlap.`,
    };
  }

  if (!best.restrOk && bestSpanOverlap >= 0.5) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "restriction_mismatch",
      detail: `Restriction/exclusivity polarity mismatch ("only"/"enterprise-only"/"except") against cited clause.`,
    };
  }

  if (!best.numCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "numeric_mismatch",
      detail: `Numeric/price token (${best.numCheck.missing.join(", ")}) missing from the best matching source span.`,
    };
  }

  if (!best.tierCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "tier_mismatch",
      detail: `Plan/tier quantifier (${best.tierCheck.missing.join(", ")}) missing from the best matching single source span (possible scattered-word stitching).`,
    };
  }

  if (!best.billingCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "billing_mismatch",
      detail: `Billing cadence (${best.billingCheck.missing.join(", ")}) missing from the best matching single source span.`,
    };
  }

  if (overlapRatio < MIN_OVERLAP_RATIO) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "low_overlap",
      detail: `Meaningful token overlap ${(overlapRatio * 100).toFixed(0)}% is below ${(MIN_OVERLAP_RATIO * 100).toFixed(0)}% threshold.`,
    };
  }

  if (bestSpanOverlap < requiredSpanOverlap) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "single_span_mismatch",
      detail: `Single-span overlap ${(bestSpanOverlap * 100).toFixed(0)}% is below ${(requiredSpanOverlap * 100).toFixed(0)}% threshold (tokens appear scattered across distant spans).`,
    };
  }

  return {
    ok: false,
    overlapRatio,
    bestSpanOverlap,
    exactMatch: false,
    reason: "no_contiguous_match",
    detail: `No contiguous 2-word phrase match inside the best single source span (${(bestSpanOverlap * 100).toFixed(0)}% overlap).`,
  };
}

/** Boolean helper verifying a quote against cited source text. */
export function verifyQuoteOverlap(quote: string, sourceText: string): boolean {
  return verifyQuoteDetailed(quote, sourceText).ok;
}

/**
 * Verifies every fact and evidence reference in a teardown against fetched sources.
 * Unverified `stated`/`observed` facts are downgraded to `inferred`, and dangling
 * fact references are stripped across all sections.
 */
export function verifyGrounding(teardown: Teardown, docs: GroundingSourceDoc[]): VerifyGroundingResult {
  const byId = new Map(docs.map((d) => [d.source.id, d]));
  const validFactIds = new Set<string>();
  const finalLabelById = new Map<string, Fact["label"]>();
  const details: FactVerificationDetail[] = [];
  let downgraded = 0;

  const facts: Fact[] = teardown.facts.map((f, idx) => {
    const id = f.id || `F${idx + 1}`;
    validFactIds.add(id);

    if (f.label === "inferred") {
      finalLabelById.set(id, "inferred");
      details.push({
        factId: id,
        originalLabel: f.label,
        finalLabel: "inferred",
        action: "passthrough",
        overlapRatio: null,
        detail: "Already labelled inferred; passed through untouched.",
      });
      return { ...f, id };
    }

    const doc = f.sourceId ? byId.get(f.sourceId) : undefined;
    if (!doc || !doc.text.trim()) {
      downgraded++;
      finalLabelById.set(id, "inferred");
      details.push({
        factId: id,
        originalLabel: f.label,
        finalLabel: "inferred",
        action: "downgrade",
        overlapRatio: 0,
        reason: "missing_source",
        detail: f.sourceId
          ? `Source ${f.sourceId} missing from fetched corpus; downgraded to inferred.`
          : "No sourceId attached to non-inferred fact; downgraded to inferred.",
      });
      return { ...f, id, label: "inferred", sourceId: undefined, quote: undefined };
    }

    const cleanQuote = (f.quote ?? "").trim();
    const isMetadataSource = doc.source.kind === "headers" || doc.source.kind === "dns";

    if (f.label === "observed") {
      if (!cleanQuote) {
        if (isMetadataSource) {
          const claimCheck = verifyClaimAgainstQuote(f.claim, "", {
            label: "observed",
            sourceText: doc.text,
          });
          if (!claimCheck.ok) {
            downgraded++;
            finalLabelById.set(id, "inferred");
            details.push({
              factId: id,
              originalLabel: f.label,
              finalLabel: "inferred",
              action: "downgrade",
              overlapRatio: claimCheck.overlapRatio,
              reason: claimCheck.reason,
              detail: `${claimCheck.detail} Downgraded to inferred.`,
            });
            return { ...f, id, label: "inferred", quote: undefined };
          }
          finalLabelById.set(id, "observed");
          details.push({
            factId: id,
            originalLabel: f.label,
            finalLabel: "observed",
            action: "fallback_keep",
            overlapRatio: null,
            detail: `Observed ${doc.source.kind} metadata fact backed by ${doc.source.id}; preserved via metadata fallback.`,
          });
          return { ...f, id };
        }
        downgraded++;
        finalLabelById.set(id, "inferred");
        details.push({
          factId: id,
          originalLabel: f.label,
          finalLabel: "inferred",
          action: "downgrade",
          overlapRatio: 0,
          reason: "empty_quote",
          detail: `Observed fact citing non-metadata source ${doc.source.id} has no quote; downgraded to inferred.`,
        });
        return { ...f, id, label: "inferred", quote: undefined };
      }

      const tokens = tokenizeMeaningful(cleanQuote);
      if (cleanQuote.length < MIN_STATED_QUOTE_CHARS || tokens.length < MIN_MEANINGFUL_TOKENS) {
        if (isMetadataSource && matchesObservedToken(cleanQuote, doc.text)) {
          const claimCheck = verifyClaimAgainstQuote(f.claim, cleanQuote, {
            label: "observed",
            sourceText: doc.text,
          });
          if (!claimCheck.ok) {
            downgraded++;
            finalLabelById.set(id, "inferred");
            details.push({
              factId: id,
              originalLabel: f.label,
              finalLabel: "inferred",
              action: "downgrade",
              overlapRatio: claimCheck.overlapRatio,
              reason: claimCheck.reason,
              detail: `${claimCheck.detail} Downgraded to inferred.`,
            });
            return { ...f, id, label: "inferred", quote: undefined };
          }
          finalLabelById.set(id, "observed");
          details.push({
            factId: id,
            originalLabel: f.label,
            finalLabel: "observed",
            action: "keep",
            overlapRatio: 1,
            detail: `Observed ${doc.source.kind} token "${cleanQuote}" verified in ${doc.source.id}.`,
          });
          return { ...f, id };
        }
        downgraded++;
        finalLabelById.set(id, "inferred");
        details.push({
          factId: id,
          originalLabel: f.label,
          finalLabel: "inferred",
          action: "downgrade",
          overlapRatio: 0,
          reason: "quote_too_short",
          detail: isMetadataSource
            ? `Observed ${doc.source.kind} token "${cleanQuote}" not found in ${doc.source.id}; downgraded to inferred.`
            : `Short quote "${cleanQuote}" not permitted for non-header/DNS source ${doc.source.id}; downgraded to inferred.`,
        });
        return { ...f, id, label: "inferred", quote: undefined };
      }
    }

    // Stated facts (and full-length observed quotes) must pass full quote verification.
    if (!cleanQuote) {
      downgraded++;
      finalLabelById.set(id, "inferred");
      details.push({
        factId: id,
        originalLabel: f.label,
        finalLabel: "inferred",
        action: "downgrade",
        overlapRatio: 0,
        reason: "empty_quote",
        detail: `Stated fact citing ${doc.source.id} has no verbatim quote; downgraded to inferred.`,
      });
      return { ...f, id, label: "inferred", quote: undefined };
    }

    const qRes = verifyQuoteDetailed(cleanQuote, doc.text);
    if (!qRes.ok) {
      downgraded++;
      finalLabelById.set(id, "inferred");
      details.push({
        factId: id,
        originalLabel: f.label,
        finalLabel: "inferred",
        action: "downgrade",
        overlapRatio: qRes.overlapRatio,
        reason: qRes.reason,
        detail: `${qRes.detail} Downgraded to inferred.`,
      });
      return { ...f, id, label: "inferred", quote: undefined };
    }

    const cRes = verifyClaimAgainstQuote(f.claim, cleanQuote, {
      label: f.label,
      sourceText: doc.text,
    });
    if (!cRes.ok) {
      downgraded++;
      finalLabelById.set(id, "inferred");
      details.push({
        factId: id,
        originalLabel: f.label,
        finalLabel: "inferred",
        action: "downgrade",
        overlapRatio: cRes.overlapRatio,
        reason: cRes.reason,
        detail: `${cRes.detail} Downgraded to inferred.`,
      });
      return { ...f, id, label: "inferred", quote: undefined };
    }

    finalLabelById.set(id, f.label);
    details.push({
      factId: id,
      originalLabel: f.label,
      finalLabel: f.label,
      action: "keep",
      overlapRatio: qRes.overlapRatio,
      detail: `${qRes.detail} (${doc.source.id})`,
    });
    return { ...f, id };
  });

  let strippedRefs = 0;
  const cleanRefs = (refs: string[]): string[] => {
    const kept = refs.filter((r) => validFactIds.has(r));
    strippedRefs += refs.length - kept.length;
    return kept;
  };

  const cleaned: Teardown = {
    ...teardown,
    sources: docs.map((d) => d.source),
    facts,
    dimensions: {
      data: { ...teardown.dimensions.data, evidence: cleanRefs(teardown.dimensions.data.evidence) },
      integrations: { ...teardown.dimensions.integrations, evidence: cleanRefs(teardown.dimensions.integrations.evidence) },
      realtime: { ...teardown.dimensions.realtime, evidence: cleanRefs(teardown.dimensions.realtime.evidence) },
      compliance: { ...teardown.dimensions.compliance, evidence: cleanRefs(teardown.dimensions.compliance.evidence) },
      domain: { ...teardown.dimensions.domain, evidence: cleanRefs(teardown.dimensions.domain.evidence) },
      frontend: { ...teardown.dimensions.frontend, evidence: cleanRefs(teardown.dimensions.frontend.evidence) },
      infra: { ...teardown.dimensions.infra, evidence: cleanRefs(teardown.dimensions.infra.evidence) },
    },
    hardProblems: teardown.hardProblems.map((h) => ({ ...h, evidence: cleanRefs(h.evidence) })),
    platforms: teardown.platforms.map((p) => ({ ...p, evidence: cleanRefs(p.evidence) })),
    stack: teardown.stack.map((s) => {
      const ev = cleanRefs(s.evidence);
      const hasGroundedFact = ev.some((ref) => finalLabelById.get(ref) !== "inferred");
      return {
        ...s,
        evidence: ev,
        label: !hasGroundedFact && s.label !== "inferred" ? "inferred" : s.label,
      };
    }),
    lockIn: {
      export: { ...teardown.lockIn.export, evidence: cleanRefs(teardown.lockIn.export.evidence) },
      api: { ...teardown.lockIn.api, evidence: cleanRefs(teardown.lockIn.api.evidence) },
      planGated: { ...teardown.lockIn.planGated, evidence: cleanRefs(teardown.lockIn.planGated.evidence) },
      openFormats: { ...teardown.lockIn.openFormats, evidence: cleanRefs(teardown.lockIn.openFormats.evidence) },
    },
  };

  return { teardown: cleaned, downgraded, strippedRefs, details };
}
