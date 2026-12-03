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
 * 4. Numeric, price, percentage, and quantity claims in a quote (e.g. `$30`, `99.9%`,
 *    `500`) must appear in the cited source text.
 * 5. Negation polarity (`not`, `no`, `never`, `without`, `cannot`, ...) and
 *    exclusivity/restriction polarity (`only`, `except`, `enterprise-only`, ...)
 *    must match the best-matching clause in the cited source text.
 * 6. Quotes that are not exact normalized substrings must achieve >= 55% meaningful
 *    token overlap AND either a contiguous 2-word phrase match or >= 65% overlap
 *    against a single source clause.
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
  | "negation_mismatch"
  | "restriction_mismatch"
  | "low_overlap"
  | "no_contiguous_match";

export type QuoteVerificationResult = {
  ok: boolean;
  overlapRatio: number;
  bestSpanOverlap: number;
  exactMatch: boolean;
  reason?: QuoteFailureReason;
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

const MIN_STATED_QUOTE_CHARS = 12;
const MIN_MEANINGFUL_TOKENS = 2;
const MIN_OVERLAP_RATIO = 0.55;
const MIN_SINGLE_SPAN_OVERLAP = 0.65;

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

function checkNumericFidelity(quote: string, sourceText: string): { ok: boolean; missing: string[] } {
  const quoteNums = extractNumericTokens(quote);
  if (quoteNums.length === 0) return { ok: true, missing: [] };
  const sourceNums = new Set(extractNumericTokens(sourceText));
  const missing = quoteNums.filter((n) => !sourceNums.has(n));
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

  const numCheck = checkNumericFidelity(cleanQuote, cleanSource);
  const overlapRatio = Math.round(quoteOverlapRatio(cleanQuote, cleanSource) * 1000) / 1000;
  if (!numCheck.ok) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap: 0,
      exactMatch: false,
      reason: "numeric_mismatch",
      detail: `Numeric/price claim (${numCheck.missing.join(", ")}) not found in cited source.`,
    };
  }

  const normQuote = normalizeWhitespace(cleanQuote);
  const normSource = normalizeWhitespace(cleanSource);
  const exactMatch = normSource.includes(normQuote);

  const clauses = splitClauses(cleanSource);
  let bestClause = normSource;
  let bestSpanOverlap = -1;

  if (exactMatch) {
    const enclosing = clauses.find((c) => normalizeWhitespace(c).includes(normQuote));
    if (enclosing) {
      bestClause = normalizeWhitespace(enclosing);
      bestSpanOverlap = 1;
    } else {
      bestSpanOverlap = 1;
    }
  } else {
    for (const clause of clauses) {
      const score = quoteOverlapRatio(cleanQuote, clause);
      if (score > bestSpanOverlap) {
        bestSpanOverlap = score;
        bestClause = normalizeWhitespace(clause);
      }
    }
  }
  bestSpanOverlap = Math.round(Math.max(0, bestSpanOverlap) * 1000) / 1000;

  if (NEGATION_RE.test(normQuote) !== NEGATION_RE.test(bestClause)) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch,
      reason: "negation_mismatch",
      detail: `Negation polarity mismatch against cited clause despite ${(overlapRatio * 100).toFixed(0)}% token overlap.`,
    };
  }

  if (RESTRICTION_RE.test(normQuote) !== RESTRICTION_RE.test(bestClause)) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch,
      reason: "restriction_mismatch",
      detail: `Restriction/exclusivity polarity mismatch ("only"/"enterprise-only"/"except") against cited clause.`,
    };
  }

  if (exactMatch) {
    return {
      ok: true,
      overlapRatio: 1,
      bestSpanOverlap: 1,
      exactMatch: true,
      detail: "Exact normalized quote match verified against cited source.",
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

  const contiguous = hasContiguousBigram(cleanQuote, cleanSource);
  if (!contiguous && bestSpanOverlap < MIN_SINGLE_SPAN_OVERLAP) {
    return {
      ok: false,
      overlapRatio,
      bestSpanOverlap,
      exactMatch: false,
      reason: "no_contiguous_match",
      detail: `No contiguous phrase match and single-clause overlap ${(bestSpanOverlap * 100).toFixed(0)}% is below ${(MIN_SINGLE_SPAN_OVERLAP * 100).toFixed(0)}%.`,
    };
  }

  return {
    ok: true,
    overlapRatio,
    bestSpanOverlap,
    exactMatch: false,
    detail: `Verified with ${(overlapRatio * 100).toFixed(0)}% meaningful token overlap${contiguous ? " and contiguous phrase match" : ""}.`,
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
