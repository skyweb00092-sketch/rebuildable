import { z } from "zod";

/**
 * Canonical teardown schema. Everything (seed data, LLM output, API, MCP)
 * conforms to this. Scores that can be derived are NOT stored here: they are
 * computed deterministically in `scoring.ts` so the LLM never "decides" them.
 */

export const DIMENSIONS = [
  { key: "data", label: "Data & storage", hint: "Volume, shape and durability of the data." },
  { key: "integrations", label: "Integrations & 3rd-party APIs", hint: "External platforms, rate limits, terms." },
  { key: "realtime", label: "Real-time & latency", hint: "Sync, collaboration, streaming, low latency." },
  { key: "compliance", label: "Privacy, security & compliance", hint: "SSO, audit, regulated data, certifications." },
  { key: "domain", label: "Core algorithm & domain logic", hint: "The intrinsically hard logic of the product." },
  { key: "frontend", label: "Frontend complexity", hint: "Editors, canvases, rich interaction." },
  { key: "infra", label: "Infrastructure & operations", hint: "Scale, queues, media pipelines, on-call load." },
] as const;

export type DimensionKey = (typeof DIMENSIONS)[number]["key"];
export const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key) as [DimensionKey, ...DimensionKey[]];

export const CATEGORIES = [
  "Productivity",
  "Developer Tools",
  "Design",
  "Communication",
  "AI",
  "Automation",
  "Website Builders",
  "Analytics",
  "Video",
  "Forms",
  "Storage",
  "Customer Support",
  "Finance",
  "Media",
  "Marketing",
  "Commerce",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const EvidenceLabel = z.enum(["observed", "stated", "inferred"]);
export type EvidenceLabel = z.infer<typeof EvidenceLabel>;

export const Confidence = z.enum(["low", "medium", "high"]);
export type Confidence = z.infer<typeof Confidence>;

export const SourceSchema = z.object({
  id: z.string().describe("Stable id like S1, S2"),
  url: z.string(),
  kind: z
    .enum(["homepage", "pricing", "docs", "api", "changelog", "security", "legal", "jobs", "blog", "headers", "dns", "platform", "repo", "other"])
    .default("other"),
  title: z.string().optional(),
  fetchedAt: z.string().describe("ISO date"),
  status: z.enum(["fetched", "blocked", "error", "skipped"]).default("fetched"),
  note: z.string().optional(),
});
export type Source = z.infer<typeof SourceSchema>;

export const FactSchema = z.object({
  id: z.string().describe("Stable id like F1, F2"),
  claim: z.string().describe("One plain-English sentence."),
  quote: z.string().optional().describe("Verbatim snippet from the source supporting the claim."),
  sourceId: z.string().optional(),
  label: EvidenceLabel,
  topic: z.enum(["stack", "pricing", "scale", "feature", "api", "export", "security", "platform", "team", "other"]).default("other"),
});
export type Fact = z.infer<typeof FactSchema>;

export const DimensionScoreSchema = z.object({
  score: z.number().int().min(1).max(5),
  reason: z.string(),
  evidence: z.array(z.string()).default([]).describe("Fact ids"),
});

export const ComponentSchema = z.object({
  id: z.string().describe("kebab-case id"),
  name: z.string(),
  description: z.string(),
  tier: z.enum(["core", "mvp", "parity"]).describe("core = first working version, mvp = launchable, parity = closer to the original"),
  days: z.tuple([z.number().min(0), z.number().min(0)]).describe("[low, high] working days for 1 dev directing AI coding agents"),
  risk: z.enum(["low", "medium", "high"]).default("medium"),
});
export type Component = z.infer<typeof ComponentSchema>;

export const HardProblemSchema = z.object({
  title: z.string(),
  detail: z.string(),
  type: z.enum(["engineering", "platform", "data", "scale", "legal", "network-effects"]),
  difficulty: z.enum(["medium", "high", "extreme"]),
  evidence: z.array(z.string()).default([]),
});
export type HardProblem = z.infer<typeof HardProblemSchema>;

export const StackRowSchema = z.object({
  layer: z.string(),
  choice: z.string(),
  label: EvidenceLabel,
  reason: z.string(),
  evidence: z.array(z.string()).default([]),
});
export type StackRow = z.infer<typeof StackRowSchema>;

export const AlternativeSchema = z.object({
  name: z.string(),
  url: z.string(),
  license: z.string(),
  covers: z.string(),
  missing: z.string(),
  selfHostable: z.boolean().default(true),
});
export type Alternative = z.infer<typeof AlternativeSchema>;

export const PlatformSchema = z.object({
  name: z.string(),
  role: z.string(),
  risk: z.string().describe("Cost, rate-limit or terms risk"),
  evidence: z.array(z.string()).default([]),
});

export const LockInSignal = z.object({
  status: z.enum(["yes", "partial", "no", "unknown"]),
  note: z.string(),
  evidence: z.array(z.string()).default([]),
});

export const LockInSchema = z.object({
  export: LockInSignal.describe("Can users export their data in an open format?"),
  api: LockInSignal.describe("Is there a documented public API?"),
  planGated: LockInSignal.describe("Is export/API restricted to paid plans? yes = restricted"),
  openFormats: LockInSignal.describe("Are exports in open formats (CSV, Markdown, JSON, standard files)?"),
});
export type LockIn = z.infer<typeof LockInSchema>;

export const DetectedTechSchema = z.object({
  name: z.string(),
  category: z.string(),
  confidence: z.number().min(0).max(100),
});

export const VerdictSchema = z.object({
  approach: z.enum(["build", "fork", "compose", "dont"]).describe("build from scratch, fork an OSS project, compose existing services, or don't (moat is non-software)"),
  headline: z.string().describe("Imperative, <= 8 words, e.g. 'Fork AppFlowy, then add sync'"),
  rationale: z.string(),
  bestFor: z.string(),
  notFor: z.string(),
});

export const TeardownSchema = z.object({
  slug: z.string(),
  name: z.string(),
  domain: z.string(),
  url: z.string(),
  category: z.enum(CATEGORIES),
  tagline: z.string().describe("What the product does, one sentence, neutral tone."),
  researchedAt: z.string(),
  version: z.number().int().default(1),
  confidence: Confidence,
  mode: z.enum(["curated", "llm", "heuristic"]).default("curated"),
  verdict: VerdictSchema,
  dimensions: z.object(
    Object.fromEntries(DIMENSION_KEYS.map((k) => [k, DimensionScoreSchema])) as Record<DimensionKey, typeof DimensionScoreSchema>,
  ),
  coreScope: z.string().describe("What the first working version does."),
  mvpScope: z.string().describe("What a launchable MVP includes."),
  biggestUncertainty: z.string(),
  components: z.array(ComponentSchema).min(3),
  foundationDays: z.tuple([z.number(), z.number()]).default([4, 8]),
  hardProblems: z.array(HardProblemSchema).min(1),
  moat: z.array(z.string()).default([]).describe("Things software alone cannot reproduce: network effects, licensed content, data, brand."),
  platforms: z.array(PlatformSchema).default([]),
  stack: z.array(StackRowSchema).min(3),
  alternatives: z.array(AlternativeSchema).default([]),
  lockIn: LockInSchema,
  detectedTech: z.array(DetectedTechSchema).default([]),
  sources: z.array(SourceSchema).default([]),
  facts: z.array(FactSchema).default([]),
  gaps: z.array(z.string()).default([]).describe("What we could not find."),
});
export type Teardown = z.infer<typeof TeardownSchema>;
export type TeardownInput = z.input<typeof TeardownSchema>;

/** Lightweight row used by listings, search, API list endpoints. */
export type TeardownSummary = {
  slug: string;
  name: string;
  domain: string;
  category: Category;
  tagline: string;
  score: number;
  label: string;
  coreDays: [number, number];
  mvpDays: [number, number];
  approach: Teardown["verdict"]["approach"];
  verdict: string;
  hardest: string;
  lockInScore: number | null;
  researchedAt: string;
  confidence: Confidence;
  alternatives: string[];
  views: number;
};
