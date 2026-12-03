import "server-only";
import crypto from "node:crypto";
import { generateText, Output, type LanguageModel } from "ai";
import { google } from "@ai-sdk/google";
import { anthropic } from "@ai-sdk/anthropic";
import { createOpenAI, openai } from "@ai-sdk/openai";
import { db, nowIso } from "./db";
import { upsertTeardown } from "./repo";
import { TeardownSchema, type Source, type Teardown, type Fact } from "./schema";
import { extractReadableText, inspectDns, loadRobots, normalizeTargetUrl, safeFetch, type DnsSignals } from "./fetcher";
import { detectFromSignals, gradeSecurityHeaders, type DetectedTech } from "./stack-detector";
import { slugify } from "./site";
import { recordStageMetric } from "./telemetry";

export type EngineStage = "resolve" | "robots" | "fetch" | "stack" | "analyze" | "ground" | "save" | "done" | "error";

export type ProviderInfo = {
  provider: "google" | "anthropic" | "openai" | "openrouter" | "heuristic";
  modelId: string;
  model: LanguageModel | null;
};

export function resolveProvider(): ProviderInfo {
  const pref = (process.env.LLM_PROVIDER || "").toLowerCase();
  const customModel = process.env.LLM_MODEL;

  const tryGoogle = (): ProviderInfo | null =>
    process.env.GOOGLE_GENERATIVE_AI_API_KEY
      ? { provider: "google", modelId: customModel || "gemini-2.5-flash", model: google(customModel || "gemini-2.5-flash") }
      : null;
  const tryAnthropic = (): ProviderInfo | null =>
    process.env.ANTHROPIC_API_KEY
      ? { provider: "anthropic", modelId: customModel || "claude-sonnet-4-5", model: anthropic(customModel || "claude-sonnet-4-5") }
      : null;
  const tryOpenAI = (): ProviderInfo | null =>
    process.env.OPENAI_API_KEY
      ? { provider: "openai", modelId: customModel || "gpt-4o-mini", model: openai(customModel || "gpt-4o-mini") }
      : null;
  const tryOpenRouter = (): ProviderInfo | null => {
    if (!process.env.OPENROUTER_API_KEY) return null;
    const or = createOpenAI({ baseURL: "https://openrouter.ai/api/v1", apiKey: process.env.OPENROUTER_API_KEY });
    const id = customModel || "google/gemini-2.5-flash";
    return { provider: "openrouter", modelId: id, model: or(id) };
  };

  if (pref === "google") return tryGoogle() ?? { provider: "heuristic", modelId: "heuristic-v1", model: null };
  if (pref === "anthropic") return tryAnthropic() ?? { provider: "heuristic", modelId: "heuristic-v1", model: null };
  if (pref === "openai") return tryOpenAI() ?? { provider: "heuristic", modelId: "heuristic-v1", model: null };
  if (pref === "openrouter") return tryOpenRouter() ?? { provider: "heuristic", modelId: "heuristic-v1", model: null };

  return tryGoogle() ?? tryAnthropic() ?? tryOpenAI() ?? tryOpenRouter() ?? { provider: "heuristic", modelId: "heuristic-v1", model: null };
}

async function emit(jobId: string, stage: EngineStage, message: string, data?: unknown) {
  const c = await db();
  await c.execute({
    sql: "INSERT INTO job_events (job_id, ts, stage, message, data) VALUES (?,?,?,?,?)",
    args: [jobId, nowIso(), stage, message, data !== undefined ? JSON.stringify(data) : null],
  });
}

async function setJob(jobId: string, patch: { status?: string; slug?: string; mode?: string; error?: string; attempts?: number }) {
  const c = await db();
  const cols: string[] = ["updated_at = ?"];
  const args: (string | number | null)[] = [nowIso()];
  if (patch.status !== undefined) { cols.push("status = ?"); args.push(patch.status); }
  if (patch.slug !== undefined) { cols.push("slug = ?"); args.push(patch.slug); }
  if (patch.mode !== undefined) { cols.push("mode = ?"); args.push(patch.mode); }
  if (patch.error !== undefined) { cols.push("error = ?"); args.push(patch.error); }
  if (patch.attempts !== undefined) { cols.push("attempts = ?"); args.push(patch.attempts); }
  args.push(jobId);
  await c.execute({ sql: `UPDATE jobs SET ${cols.join(", ")} WHERE id = ?`, args });
}

function isRetryableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (/robots\.txt|private|local address|empty url|public domain|not allowed/.test(msg)) return false;
  return /timeout|abort|econnreset|enotfound|429|502|503|504|network|fetch failed/.test(msg);
}

export async function createJob(input: string): Promise<string> {
  const id = crypto.randomUUID();
  const c = await db();
  const now = nowIso();
  const maxAttempts = 3;
  await c.execute({
    sql: "INSERT INTO jobs (id, input, status, attempts, max_attempts, created_at, updated_at) VALUES (?, ?, 'queued', 1, ?, ?, ?)",
    args: [id, input.trim(), maxAttempts, now, now],
  });
  (async () => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await setJob(id, { attempts: attempt });
        await runJob(id, input.trim());
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt < maxAttempts && isRetryableError(err)) {
          const backoffMs = 800 * Math.pow(2, attempt - 1);
          await emit(id, "resolve", `Transient error (${msg}); retrying attempt ${attempt + 1}/${maxAttempts} in ${backoffMs}ms`);
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        await emit(id, "error", msg);
        await setJob(id, { status: "error", error: msg });
        return;
      }
    }
  })();
  return id;
}

type FetchedDoc = {
  source: Source;
  text: string;
  headers?: Record<string, string>;
};

function guessTargetUrl(raw: string): URL {
  const s = raw.trim();
  if (s.includes(".")) return normalizeTargetUrl(s);
  const clean = s.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!clean) throw new Error("Enter a website URL or product name");
  return normalizeTargetUrl(`https://${clean}.com`);
}

function classifyKind(u: string): Source["kind"] {
  const p = u.toLowerCase();
  if (/pricing|plans/.test(p)) return "pricing";
  if (/developer|\/api|openapi/.test(p)) return "api";
  if (/docs|documentation|help/.test(p)) return "docs";
  if (/changelog|releases|whats-new/.test(p)) return "changelog";
  if (/security|trust/.test(p)) return "security";
  if (/privacy|terms|legal/.test(p)) return "legal";
  if (/careers|jobs/.test(p)) return "jobs";
  if (/github\.com/.test(p)) return "repo";
  return "other";
}

function canonicalKey(u: string): string {
  try {
    const parsed = new URL(u);
    return `${parsed.hostname.replace(/^www\./, "")}${parsed.pathname.replace(/\/+$/, "") || "/"}`.toLowerCase();
  } catch {
    return u.toLowerCase();
  }
}

async function gatherPublicEvidence(jobId: string, target: URL): Promise<{
  finalUrl: string;
  host: string;
  title: string;
  description: string;
  docs: FetchedDoc[];
  tech: DetectedTech[];
  dns: DnsSignals;
  securityGrade: string;
  gaps: string[];
}> {
  const today = new Date().toISOString().slice(0, 10);
  const origin = target.origin;
  const apex = target.hostname.replace(/^www\./, "");

  await emit(jobId, "robots", `Checking robots.txt and DNS for ${apex}`);
  const [robots, dns] = await Promise.all([loadRobots(origin), inspectDns(apex)]);

  if (!robots.isAllowed(target.toString())) {
    throw new Error(`${apex} disallows automated fetching in robots.txt. Stopped.`);
  }

  await emit(jobId, "fetch", `Fetching homepage ${target.toString()}`);
  const homeRes = await safeFetch(target.toString(), { timeoutMs: 9000 });
  const homeFinal = new URL(homeRes.finalUrl);
  const homeParsed = extractReadableText(homeRes.body);
  const tech = detectFromSignals(homeRes, dns);
  const sec = gradeSecurityHeaders(homeRes.headers);

  await emit(jobId, "stack", `Detected ${tech.length} technologies · security headers grade ${sec.grade}`, {
    tech: tech.slice(0, 10),
    securityGrade: sec.grade,
  });

  const docs: FetchedDoc[] = [];
  const seen = new Set<string>();
  let sid = 1;
  const nextId = () => `S${sid++}`;

  seen.add(canonicalKey(homeRes.finalUrl));
  docs.push({
    source: { id: nextId(), url: homeRes.finalUrl, kind: "homepage", title: homeParsed.title || homeFinal.hostname, fetchedAt: today, status: "fetched" },
    text: `${homeParsed.title}\n${homeParsed.description}\n${homeParsed.text}`.slice(0, 6500),
  });

  const interestingHeaderLines = Object.entries(homeRes.headers)
    .filter(([k]) => /^(server|x-powered|via|x-vercel|x-nextjs|x-opennext|cf-ray|x-cache|strict-transport|content-security|x-frame|permissions-policy)/i.test(k))
    .map(([k, v]) => `${k}: ${v.slice(0, 180)}`)
    .join("\n");
  docs.push({
    source: { id: nextId(), url: homeRes.finalUrl, kind: "headers", title: "HTTP response headers & stack signals", fetchedAt: today, status: "fetched" },
    text: `${interestingHeaderLines}\nDetected tech: ${tech.map((t) => `${t.name} (${t.category}, ${t.evidence})`).join("; ")}`,
    headers: homeRes.headers,
  });

  if (dns.mx.length || dns.ns.length || dns.txt.length) {
    docs.push({
      source: { id: nextId(), url: `https://${apex}`, kind: "dns", title: "Public DNS (NS/MX/TXT)", fetchedAt: today, status: "fetched" },
      text: `NS: ${dns.ns.join(", ")}\nMX: ${dns.mx.join(", ")}\nTXT: ${dns.txt.slice(0, 8).join(" | ")}`,
    });
  }

  // Discover high-signal subpages from homepage links + common paths (deduplicated!)
  const candidates: string[] = [];
  const interestingPath = /\/(pricing|plans|docs|developers?|api|changelog|releases|security|trust|export|integrations|features)(\/|$)/i;
  for (const href of homeParsed.links) {
    try {
      const abs = new URL(href, homeRes.finalUrl);
      if ((abs.hostname === homeFinal.hostname || abs.hostname.endsWith(`.${apex}`)) && interestingPath.test(abs.pathname)) {
        candidates.push(abs.toString().split("#")[0]);
      }
    } catch {
      // ignore malformed href
    }
  }
  for (const p of ["/pricing", "/docs", "/developers", "/security", "/changelog"]) {
    candidates.push(`${homeFinal.origin}${p}`);
  }
  candidates.push(`https://docs.${apex}/`, `https://developers.${apex}/`, `https://developer.${apex}/`);

  // Deduplicate and take top 7 candidates covering distinct kinds
  const picked: string[] = [];
  const kindsPicked = new Set<string>();
  for (const u of candidates) {
    const key = canonicalKey(u);
    if (seen.has(key)) continue;
    const kind = classifyKind(u);
    if (kindsPicked.has(kind) && picked.length >= 5) continue;
    seen.add(key);
    kindsPicked.add(kind);
    picked.push(u);
    if (picked.length >= 7) break;
  }

  const gaps: string[] = [];
  await emit(jobId, "fetch", `Fetching up to ${picked.length} public subpages (pricing, docs, API, security, changelog)`);

  await Promise.all(
    picked.map(async (u) => {
      if (new URL(u).origin === homeFinal.origin && !robots.isAllowed(u)) {
        gaps.push(`${u} blocked by robots.txt`);
        return;
      }
      try {
        const r = await safeFetch(u, { timeoutMs: 6000, maxBytes: 350_000 });
        if (r.status >= 200 && r.status < 300 && /html|text|json/i.test(r.contentType)) {
          const parsed = extractReadableText(r.body);
          if (parsed.text.length > 120) {
            docs.push({
              source: { id: nextId(), url: r.finalUrl, kind: classifyKind(r.finalUrl), title: parsed.title || classifyKind(r.finalUrl), fetchedAt: today, status: "fetched" },
              text: `${parsed.title}\n${parsed.description}\n${parsed.text}`.slice(0, 4200),
            });
          }
        }
      } catch {
        // Subdomain or path doesn't exist — normal, don't clutter gaps unless primary
      }
    }),
  );

  await emit(jobId, "fetch", `Collected ${docs.length} verified public sources`, { sources: docs.map((d) => ({ id: d.source.id, url: d.source.url, kind: d.source.kind })) });

  return {
    finalUrl: homeRes.finalUrl,
    host: homeFinal.hostname.replace(/^www\./, ""),
    title: homeParsed.title || apex,
    description: homeParsed.description,
    docs,
    tech,
    dns,
    securityGrade: sec.grade,
    gaps,
  };
}

/** Verify every observed/stated fact has a real sourceId and token overlap with that source; downgrade unverified facts to inferred. */
function verifyGrounding(teardown: Teardown, docs: FetchedDoc[]): { teardown: Teardown; downgraded: number } {
  const byId = new Map(docs.map((d) => [d.source.id, d.text.toLowerCase()]));
  const validFactIds = new Set<string>();
  let downgraded = 0;

  const facts: Fact[] = teardown.facts.map((f, idx) => {
    const id = f.id || `F${idx + 1}`;
    validFactIds.add(id);
    if (f.label === "inferred") return { ...f, id };
    const srcText = f.sourceId ? byId.get(f.sourceId) : undefined;
    if (!srcText) {
      downgraded++;
      return { ...f, id, label: "inferred", sourceId: undefined };
    }
    if (f.quote && f.quote.length >= 6) {
      const tokens = f.quote
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      if (tokens.length > 0) {
        const hits = tokens.filter((w) => srcText.includes(w)).length;
        if (hits / tokens.length < 0.45) {
          downgraded++;
          return { ...f, id, label: "inferred", quote: undefined };
        }
      }
    }
    return { ...f, id };
  });

  const cleanRefs = (refs: string[]) => refs.filter((r) => validFactIds.has(r));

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
      return { ...s, evidence: ev, label: ev.length === 0 && s.label !== "inferred" ? "inferred" : s.label };
    }),
    lockIn: {
      export: { ...teardown.lockIn.export, evidence: cleanRefs(teardown.lockIn.export.evidence) },
      api: { ...teardown.lockIn.api, evidence: cleanRefs(teardown.lockIn.api.evidence) },
      planGated: { ...teardown.lockIn.planGated, evidence: cleanRefs(teardown.lockIn.planGated.evidence) },
      openFormats: { ...teardown.lockIn.openFormats, evidence: cleanRefs(teardown.lockIn.openFormats.evidence) },
    },
  };
  return { teardown: cleaned, downgraded };
}

/** Deterministic heuristic teardown when no LLM API key is configured. Uses real fetched public evidence! */
function buildHeuristicTeardown(
  slug: string,
  ev: Awaited<ReturnType<typeof gatherPublicEvidence>>,
): Teardown {
  const allText = ev.docs.map((d) => d.text).join("\n").toLowerCase();
  const today = new Date().toISOString().slice(0, 10);
  const name = ev.title.split(/[|\-–—:]/)[0].trim().slice(0, 40) || ev.host;
  const tagline = (ev.description || `Web product hosted at ${ev.host}.`).slice(0, 220);

  const hasApi = /\b(rest api|graphql api|public api|api reference|developer docs|openapi|webhooks?)\b/i.test(allText);
  const hasExport = /\b(export (your )?data|export to csv|csv export|json export|data portability|markdown export)\b/i.test(allText);
  const hasRealtime = ev.tech.some((t) => t.category === "Realtime") || /\b(real-?time|collaborat|multiplayer|live sync|websocket)\b/i.test(allText);
  const hasPayments = ev.tech.some((t) => t.category === "Payments") || /\b(pricing|enterprise|billing|subscription)\b/i.test(allText);
  const hasSso = /\b(saml|sso|soc ?2|hipaa|gdpr|iso 27001|audit log)\b/i.test(allText);
  const hasAi = /\b(ai agent|llm|copilot|ai assistant|generative)\b/i.test(allText);
  const hasIntegrations = /\b(integrations?|marketplace|zapier|slack|mcp|webhooks?)\b/i.test(allText);
  const isBuilder = ev.tech.some((t) => t.category === "CMS / Builder" && !["Contentful", "Sanity"].includes(t.name));

  const apiDoc = ev.docs.find((d) => d.source.kind === "api" || /api/i.test(d.text));
  const homeDoc = ev.docs[0];
  const headerDoc = ev.docs[1];

  const facts: Fact[] = [];
  let fid = 1;
  const addFact = (claim: string, quote: string | undefined, sourceId: string | undefined, label: Fact["label"], topic: Fact["topic"]) => {
    const id = `F${fid++}`;
    facts.push({ id, claim, quote, sourceId, label, topic });
    return id;
  };

  const stackFactIds: string[] = [];
  for (const t of ev.tech.slice(0, 6)) {
    stackFactIds.push(addFact(`Public signals indicate ${t.name} (${t.category}).`, t.name, headerDoc?.source.id, "observed", "stack"));
  }
  const fApi = hasApi
    ? addFact("Public pages mention an API or developer documentation.", "api", (apiDoc ?? homeDoc).source.id, "stated", "api")
    : null;
  const fExport = hasExport
    ? addFact("Public pages mention data export capabilities.", "export", homeDoc.source.id, "stated", "export")
    : null;
  const fSec = addFact(
    `Homepage HTTP security headers scored grade ${ev.securityGrade}.`,
    undefined,
    headerDoc?.source.id,
    "observed",
    "security",
  );

  const category: Teardown["category"] = hasAi
    ? "AI"
    : /analytic|metric|telemetry/i.test(allText)
      ? "Analytics"
      : /design|canvas|vector/i.test(allText)
        ? "Design"
        : /video|screen record/i.test(allText)
          ? "Video"
          : /chat|messag|voice/i.test(allText)
            ? "Communication"
            : /payment|invoice|bank/i.test(allText)
              ? "Finance"
              : /deploy|sdk|cli|database|developer/i.test(allText)
                ? "Developer Tools"
                : "Productivity";

  const fw = ev.tech.find((t) => t.category === "Web framework" || t.category === "UI library");
  const cdn = ev.tech.find((t) => t.category === "CDN / Hosting");
  const pay = ev.tech.find((t) => t.category === "Payments");

  return {
    slug,
    name,
    domain: ev.host,
    url: ev.finalUrl,
    category,
    tagline,
    researchedAt: today,
    version: 1,
    confidence: "low",
    mode: "heuristic",
    verdict: {
      approach: isBuilder ? "compose" : "build",
      headline: isBuilder ? "Compose with managed services" : "Build a focused core MVP first",
      rationale:
        "Generated in heuristic mode (no LLM API key configured on this instance). Stack signals, headers, DNS, and public subpages were fetched live; add a Gemini/Claude/OpenAI key in .env to run full LLM architecture analysis.",
      bestFor: `Teams validating a narrower workflow than ${name} using modern full-stack primitives.`,
      notFor: `Anyone needing verified deep domain modeling without configuring an LLM provider or reviewing ${name}'s docs manually.`,
    },
    dimensions: {
      data: { score: hasRealtime ? 3 : 2, reason: "Standard SaaS relational data model inferred from public pages; internal scale is not public.", evidence: [] },
      integrations: { score: hasIntegrations ? 3 : 2, reason: hasIntegrations ? "Public pages highlight third-party integrations or webhooks." : "Limited public integration surface detected.", evidence: fApi ? [fApi] : [] },
      realtime: { score: hasRealtime ? 4 : 2, reason: hasRealtime ? "Public pages or scripts point to real-time or collaborative behavior." : "No real-time transport markers detected on the homepage.", evidence: [] },
      compliance: { score: hasSso ? 3 : 2, reason: hasSso ? "Security/enterprise compliance keywords (SSO/SOC 2/GDPR) appear on public pages." : "Standard SaaS security baseline; security headers graded " + ev.securityGrade + ".", evidence: [fSec] },
      domain: { score: hasAi ? 3 : 2, reason: hasAi ? "AI workflows require evaluation, prompt/tool orchestration, and latency budgeting." : "Core workflow complexity inferred from public marketing copy.", evidence: [] },
      frontend: { score: hasRealtime ? 4 : fw ? 3 : 2, reason: fw ? `Observed ${fw.name} on the public web surface.` : "Standard web frontend inferred.", evidence: stackFactIds.slice(0, 1) },
      infra: { score: cdn ? 2 : 2, reason: cdn ? `Observed ${cdn.name} at the edge.` : "Standard cloud web deployment inferred.", evidence: stackFactIds.slice(0, 1) },
    },
    coreScope: `A minimal single-user version of ${name}'s primary workflow with authentication and persistent storage.`,
    mvpScope: `Multi-user workspaces, core workflow, ${hasPayments ? "billing, " : ""}${hasApi ? "public API & webhooks, " : ""}and basic export.`,
    biggestUncertainty: "Heuristic mode inspects public signals only; configure an LLM API key to synthesize deeper domain-specific bottlenecks.",
    components: [
      { id: "core-workflow", name: "Primary product workflow", description: `Core domain entities and main user flow inferred for ${name}.`, tier: "core", days: [4, 8], risk: "medium" },
      { id: "ui-shell", name: "Web app shell & navigation", description: "Responsive layout, search, keyboard navigation and settings.", tier: "core", days: [2, 4], risk: "low" },
      { id: "data-layer", name: "Database schema & CRUD API", description: "Relational schema, migrations, validation and role checks.", tier: "core", days: [2, 4], risk: "low" },
      ...(hasRealtime ? [{ id: "realtime-sync", name: "Real-time sync layer", description: "WebSockets / presence and conflict resolution.", tier: "mvp" as const, days: [5, 10] as [number, number], risk: "high" as const }] : []),
      ...(hasPayments ? [{ id: "billing", name: "Subscriptions & billing", description: "Stripe checkout, webhooks, seat limits and customer portal.", tier: "mvp" as const, days: [2, 4] as [number, number], risk: "low" as const }] : []),
      ...(hasApi ? [{ id: "public-api", name: "Public REST API & webhooks", description: "API keys, rate limits, OpenAPI docs and signed webhooks.", tier: "mvp" as const, days: [3, 6] as [number, number], risk: "medium" as const }] : []),
      { id: "enterprise-sso", name: "SAML SSO & audit logs", description: "Enterprise identity, RBAC and compliance exports.", tier: "parity", days: [4, 8], risk: "medium" },
    ],
    foundationDays: [3, 6],
    hardProblems: [
      {
        title: hasRealtime ? "State synchronization under concurrent edits" : "Matching polish and edge-case coverage",
        detail: hasRealtime
          ? "Keeping multi-user state consistent with low latency requires careful conflict resolution and offline handling."
          : "Rebuilding a mature product's happy path is fast; handling years of edge cases, integrations, and reliability takes most of the effort.",
        type: "engineering",
        difficulty: hasRealtime ? "high" : "medium",
        evidence: [],
      },
      {
        title: "Distribution and switching costs",
        detail: "Shipping feature parity rarely overcomes an incumbent's brand trust, integrations, and existing user workflows.",
        type: "network-effects",
        difficulty: "high",
        evidence: [],
      },
    ],
    moat: ["Existing user base and brand trust", "Long tail of workflow edge cases and integrations"],
    platforms: [],
    stack: [
      { layer: "Frontend", choice: fw ? fw.name : "Next.js + React", label: fw ? "observed" : "inferred", reason: fw ? `Detected via ${fw.evidence}.` : "Default modern web stack.", evidence: fw && stackFactIds[0] ? [stackFactIds[0]] : [] },
      { layer: "Edge / Hosting", choice: cdn ? cdn.name : "Vercel / Cloudflare", label: cdn ? "observed" : "inferred", reason: cdn ? `Detected via ${cdn.evidence}.` : "Standard edge hosting.", evidence: cdn && stackFactIds[0] ? [stackFactIds[0]] : [] },
      { layer: "Database", choice: "PostgreSQL", label: "inferred", reason: "Reliable relational store for accounts, workspaces and domain data.", evidence: [] },
      ...(pay ? [{ layer: "Payments", choice: pay.name, label: "observed" as const, reason: `Detected via ${pay.evidence}.`, evidence: stackFactIds.slice(0, 1) }] : []),
    ],
    alternatives: [],
    lockIn: {
      export: { status: hasExport ? "yes" : "unknown", note: hasExport ? "Public pages mention data export." : "No explicit data-export statement found in the fetched pages.", evidence: fExport ? [fExport] : [] },
      api: { status: hasApi ? "yes" : "unknown", note: hasApi ? "Public pages reference an API or developer documentation." : "No public API documentation discovered in the fetched pages.", evidence: fApi ? [fApi] : [] },
      planGated: { status: "unknown", note: "Plan gating of export/API was not verified in heuristic mode.", evidence: [] },
      openFormats: { status: hasExport ? "partial" : "unknown", note: hasExport ? "Export mentioned; verify formats directly." : "Unknown from fetched pages.", evidence: fExport ? [fExport] : [] },
    },
    detectedTech: ev.tech.map((t) => ({ name: t.name, category: t.category, confidence: t.confidence })),
    sources: ev.docs.map((d) => d.source),
    facts,
    gaps: [
      ...ev.gaps,
      "Generated in heuristic mode because no LLM API key (GOOGLE_GENERATIVE_AI_API_KEY / ANTHROPIC_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY) is set.",
    ],
  };
}

export async function runJob(jobId: string, input: string) {
  await setJob(jobId, { status: "running" });
  await emit(jobId, "resolve", `Resolving target “${input}”`);

  const target = guessTargetUrl(input);
  const slug = slugify(target.hostname);
  await setJob(jobId, { slug });

  const tFetch = Date.now();
  const ev = await gatherPublicEvidence(jobId, target);
  await recordStageMetric({ jobId, stage: "fetch", durationMs: Date.now() - tFetch, ok: true });

  const prov = resolveProvider();
  await setJob(jobId, { mode: prov.provider === "heuristic" ? "heuristic" : "llm" });

  let rawTeardown: Teardown;
  const tAnalyze = Date.now();

  if (!prov.model) {
    await emit(jobId, "analyze", "No LLM API key configured — synthesizing structured teardown from live public signals (heuristic mode)");
    rawTeardown = buildHeuristicTeardown(slug, ev);
    await recordStageMetric({ jobId, stage: "analyze", durationMs: Date.now() - tAnalyze, ok: true, provider: "heuristic" });
  } else {
    await emit(jobId, "analyze", `Analyzing ${ev.docs.length} sources with ${prov.provider} (${prov.modelId})`);
    const corpus = ev.docs
      .map((d) => `=== [${d.source.id}] ${d.source.kind.toUpperCase()} · ${d.source.url} ===\n${d.text}`)
      .join("\n\n")
      .slice(0, 32_000);

    const prompt = `You are a staff software architect writing an honest, evidence-cited engineering teardown for Rebuildable.
Analyze the product at ${ev.finalUrl} (${ev.host}) using ONLY the public sources below plus general engineering knowledge (clearly labelled "inferred").

CRITICAL RULES:
1. Set slug="${slug}", domain="${ev.host}", url="${ev.finalUrl}", researchedAt="${new Date().toISOString().slice(0, 10)}", version=1, mode="llm".
2. Every fact in \`facts\` with label "observed" or "stated" MUST cite a real sourceId from the corpus (S1..S${ev.docs.length}) and include a short VERBATIM quote copied from that source. Anything not directly in the corpus MUST be labelled "inferred" with no sourceId.
3. Produce 8–12 realistic facts covering stack, features, API, data export, pricing/limits, security, and platform dependencies.
4. Rate each of the 7 dimensions honestly on 1–5 (1=trivial, 2=easy, 3=moderate, 4=hard, 5=very hard). Do not inflate scores; a simple SaaS is 2/5, Notion/Slack is 4/5, Figma/Stripe is 5/5.
5. Break the rebuild into 7–11 concrete \`components\` across tiers: "core" (first working version), "mvp" (launchable), and "parity" (closer to the original). \`days\` is [low, high] working days for 1 experienced developer directing AI coding agents (Claude Code / Cursor).
6. List 2–4 real open-source alternatives with accurate GitHub/project URLs and licenses, stating honestly what each covers and what is missing.
7. Assess \`lockIn\` (export, api, planGated, openFormats) strictly from the fetched sources — use "unknown" if not stated.
8. Keep prose crisp, specific, and non-promotional. Never encourage copying code, assets, or trademarks.

PUBLIC SOURCES:
${corpus}`;

    const res = await generateText({
      model: prov.model,
      output: Output.object({ schema: TeardownSchema }),
      prompt,
    });
    const tokensIn = res.usage?.inputTokens ?? 0;
    const tokensOut = res.usage?.outputTokens ?? 0;
    const estCost = (tokensIn * 0.0000003) + (tokensOut * 0.0000025);
    await recordStageMetric({
      jobId,
      stage: "analyze",
      durationMs: Date.now() - tAnalyze,
      ok: true,
      provider: `${prov.provider}/${prov.modelId}`,
      tokensIn,
      tokensOut,
      costUsd: estCost,
    });
    rawTeardown = {
      ...res.output,
      slug,
      domain: ev.host,
      url: ev.finalUrl,
      researchedAt: new Date().toISOString().slice(0, 10),
      mode: "llm",
      detectedTech: ev.tech.map((t) => ({ name: t.name, category: t.category, confidence: t.confidence })),
    };
  }

  const tGround = Date.now();
  await emit(jobId, "ground", "Verifying citations and running deterministic scoring rubric");
  const { teardown, downgraded } = verifyGrounding(rawTeardown, ev.docs);
  if (downgraded > 0) {
    await emit(jobId, "ground", `Grounding check downgraded ${downgraded} unverified claim${downgraded === 1 ? "" : "s"} to inferred`);
  }
  await recordStageMetric({ jobId, stage: "ground", durationMs: Date.now() - tGround, ok: true });

  const tSave = Date.now();
  await emit(jobId, "save", `Saving teardown /${teardown.slug} and computing version diff`);
  const { teardown: saved, changes } = await upsertTeardown(
    teardown,
    prov.model ? `Live ${prov.provider} (${prov.modelId}) research` : "Live public-signal heuristic research",
  );
  await recordStageMetric({ jobId, stage: "save", durationMs: Date.now() - tSave, ok: true });

  await setJob(jobId, { status: "done", slug: saved.slug });
  await emit(jobId, "done", `Ready: /${saved.slug}`, { slug: saved.slug, version: saved.version, changes });
}

export async function getJob(jobId: string) {
  const c = await db();
  const r = await c.execute({ sql: "SELECT * FROM jobs WHERE id = ?", args: [jobId] });
  if (!r.rows.length) return null;
  const row = r.rows[0];
  const evs = await c.execute({ sql: "SELECT id, ts, stage, message, data FROM job_events WHERE job_id = ? ORDER BY id ASC", args: [jobId] });
  return {
    id: String(row.id),
    input: String(row.input),
    slug: row.slug ? String(row.slug) : null,
    status: String(row.status),
    mode: row.mode ? String(row.mode) : null,
    error: row.error ? String(row.error) : null,
    events: evs.rows.map((e) => ({
      id: Number(e.id),
      ts: String(e.ts),
      stage: String(e.stage),
      message: String(e.message),
      data: e.data ? JSON.parse(String(e.data)) : null,
    })),
  };
}
