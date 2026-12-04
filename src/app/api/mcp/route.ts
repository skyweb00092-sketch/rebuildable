import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getTeardown, listSummaries } from "@/lib/repo";
import { checkStack } from "@/lib/stack-detector";
import { analyzeGitHubRepo } from "@/lib/repo-analyzer";
import { findArchitecturalTwins } from "@/lib/similarity";
import { DIFFICULTY_LABELS, lockInScore, overallScore, tierDays } from "@/lib/scoring";
import { buildAgentsMd } from "@/lib/kickoff";
import { getRateLimitKeys } from "@/lib/client-ip";
import type { Teardown } from "@/lib/schema";

/**
 * Streamable HTTP JSON-RPC 2.0 MCP endpoint for AI agents (Claude Code, Cursor, Antigravity).
 * Exposes 7 engineering tools over standard JSON-RPC 2.0.
 */

const TOOLS = [
  {
    name: "search_teardowns",
    description: "Search Rebuildable's directory of software teardowns by keyword, category, or max difficulty score.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search term (e.g. 'notion', 'chat', 'analytics')" },
        category: { type: "string", description: "Optional category filter" },
        maxScore: { type: "integer", minimum: 1, maximum: 5, description: "Optional max rebuild difficulty (1-5)" },
      },
    },
  },
  {
    name: "get_teardown",
    description: "Get the complete evidence-cited teardown for a product slug, including dimensions, hard problems, components, stack, OSS alternatives, and lock-in signals.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string", description: "Teardown slug, e.g. 'notion', 'figma', 'calendly'" } },
    },
  },
  {
    name: "compare_teardowns",
    description: "Compare two software teardowns side by side across all 7 engineering dimensions, MVP timelines, and data portability.",
    inputSchema: {
      type: "object",
      required: ["slugA", "slugB"],
      properties: {
        slugA: { type: "string" },
        slugB: { type: "string" },
      },
    },
  },
  {
    name: "find_architectural_twins",
    description: "Find products with the highest structural & engineering overlap to a given teardown slug across complexity dimensions, stack layers, and bottlenecks.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 8, default: 3 },
      },
    },
  },
  {
    name: "get_agents_md",
    description: "Generate a tailored AGENTS.md starter plan & task breakdown for building an original MVP inspired by a product.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
        tier: { type: "string", enum: ["core", "mvp", "parity"], default: "mvp" },
        teamSize: { type: "integer", minimum: 1, maximum: 20, default: 1 },
      },
    },
  },
  {
    name: "check_website_stack",
    description: "Politely inspect a public website's homepage, headers, DNS and security headers to detect its visible tech stack.",
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: { url: { type: "string", description: "Public website URL or hostname" } },
    },
  },
  {
    name: "analyze_github_repo",
    description: "Analyze any public GitHub repository (owner/repo or URL) and compute a 0–100 Fork-Readiness score across license, commit velocity, bus factor, adoption, and maintenance hygiene.",
    inputSchema: {
      type: "object",
      required: ["repo"],
      properties: { repo: { type: "string", description: "GitHub repository URL or owner/repo (e.g. 'calcom/cal.com')" } },
    },
  },
];

async function callTool(name: string, args: Record<string, unknown>) {
  if (name === "search_teardowns") {
    const q = String(args.query || "").toLowerCase();
    const cat = String(args.category || "").toLowerCase();
    const maxScore = typeof args.maxScore === "number" ? args.maxScore : 5;
    const all = await listSummaries();
    const hits = all.filter(
      (i) =>
        i.score <= maxScore &&
        (!cat || i.category.toLowerCase() === cat) &&
        (!q || i.name.toLowerCase().includes(q) || i.slug.includes(q) || i.tagline.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)),
    );
    return { count: hits.length, results: hits };
  }
  if (name === "get_teardown") {
    const t = await getTeardown(String(args.slug || "").toLowerCase());
    if (!t) throw new Error(`Teardown "${args.slug}" not found`);
    return {
      ...t,
      computed: {
        score: overallScore(t),
        label: DIFFICULTY_LABELS[overallScore(t)],
        coreDays: tierDays(t, "core"),
        mvpDays: tierDays(t, "mvp"),
        parityDays: tierDays(t, "parity"),
        portabilityScore: lockInScore(t),
      },
    };
  }
  if (name === "compare_teardowns") {
    const [a, b] = await Promise.all([getTeardown(String(args.slugA || "").toLowerCase()), getTeardown(String(args.slugB || "").toLowerCase())]);
    if (!a || !b) throw new Error("One or both slugs not found");
    return {
      a: { slug: a.slug, name: a.name, score: overallScore(a), mvpDays: tierDays(a, "mvp"), portability: lockInScore(a), dimensions: a.dimensions, verdict: a.verdict.headline },
      b: { slug: b.slug, name: b.name, score: overallScore(b), mvpDays: tierDays(b, "mvp"), portability: lockInScore(b), dimensions: b.dimensions, verdict: b.verdict.headline },
    };
  }
  if (name === "find_architectural_twins") {
    const slug = String(args.slug || "").toLowerCase();
    const limit = typeof args.limit === "number" ? Math.max(1, Math.min(8, args.limit)) : 3;
    const c = await db();
    const rows = await c.execute("SELECT data FROM teardowns");
    const all = rows.rows.map((r) => JSON.parse(String(r.data)) as Teardown);
    const target = all.find((x) => x.slug === slug);
    if (!target) throw new Error(`Teardown "${slug}" not found`);
    return { slug, twins: findArchitecturalTwins(target, all, limit) };
  }
  if (name === "get_agents_md") {
    const t = await getTeardown(String(args.slug || "").toLowerCase());
    if (!t) throw new Error(`Teardown "${args.slug}" not found`);
    const tier = (["core", "mvp", "parity"].includes(String(args.tier)) ? String(args.tier) : "mvp") as "core" | "mvp" | "parity";
    const teamSize = typeof args.teamSize === "number" ? args.teamSize : 1;
    return buildAgentsMd(t, { tier, teamSize });
  }
  if (name === "check_website_stack") {
    return await checkStack(String(args.url || ""));
  }
  if (name === "analyze_github_repo") {
    return await analyzeGitHubRepo(String(args.repo || ""));
  }
  throw new Error(`Unknown tool: ${name}`);
}

type RateLimitOutcome = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSec: number;
};

const globalForMcpRl = globalThis as unknown as {
  __mcpRateLimitFallback?: Map<string, { count: number; windowStart: number }>;
};

function getMcpRateLimitConfig(): { max: number; globalMax: number; windowSec: number } {
  const envMax = Number.parseInt(process.env.MCP_RATE_LIMIT_MAX || "", 10);
  const envGlobalMax = Number.parseInt(process.env.MCP_GLOBAL_RATE_LIMIT_MAX || "", 10);
  const envWin = Number.parseInt(process.env.MCP_RATE_LIMIT_WINDOW_SEC || "", 10);
  const max = Number.isFinite(envMax) && envMax > 0 ? envMax : 30;
  const globalMax = Number.isFinite(envGlobalMax) && envGlobalMax > 0 ? envGlobalMax : Math.max(max * 4, max);
  const windowSec = Number.isFinite(envWin) && envWin > 0 ? envWin : 60;
  return { max, globalMax, windowSec };
}

function memoryRateLimit(key: string, max: number, windowSec: number, now: number): RateLimitOutcome {
  if (!globalForMcpRl.__mcpRateLimitFallback) {
    globalForMcpRl.__mcpRateLimitFallback = new Map();
  }
  const map = globalForMcpRl.__mcpRateLimitFallback;
  const entry = map.get(key);
  let count: number;
  let windowStart: number;
  if (!entry || now - entry.windowStart >= windowSec) {
    count = 1;
    windowStart = now;
  } else {
    count = entry.count + 1;
    windowStart = entry.windowStart;
  }
  map.set(key, { count, windowStart });
  const resetAt = windowStart + windowSec;
  const allowed = count <= max;
  return {
    allowed,
    limit: max,
    remaining: Math.max(0, max - count),
    resetAt,
    retryAfterSec: allowed ? 0 : Math.max(1, resetAt - now),
  };
}

async function consumeMcpBucket(key: string, max: number, windowSec: number, now: number): Promise<RateLimitOutcome> {
  try {
    const c = await db();
    const res = await c.execute({
      sql: `INSERT INTO rate_limits (key, count, window_start)
            VALUES (?, 1, ?)
            ON CONFLICT(key) DO UPDATE SET
              count = CASE WHEN ? - rate_limits.window_start >= ? THEN 1 ELSE rate_limits.count + 1 END,
              window_start = CASE WHEN ? - rate_limits.window_start >= ? THEN ? ELSE rate_limits.window_start END
            RETURNING count, window_start`,
      args: [key, now, now, windowSec, now, windowSec, now],
    });
    const row = res.rows[0];
    const count = Number(row?.count ?? 1);
    const windowStart = Number(row?.window_start ?? now);
    const resetAt = windowStart + windowSec;
    const allowed = count <= max;
    return {
      allowed,
      limit: max,
      remaining: Math.max(0, max - count),
      resetAt,
      retryAfterSec: allowed ? 0 : Math.max(1, resetAt - now),
    };
  } catch {
    return memoryRateLimit(key, max, windowSec, now);
  }
}

async function checkMcpRateLimit(req: NextRequest): Promise<RateLimitOutcome> {
  const { max, globalMax, windowSec } = getMcpRateLimitConfig();
  const { clientKey, globalKey } = getRateLimitKeys(req, "mcp");
  const now = Math.floor(Date.now() / 1000);

  const clientOutcome = await consumeMcpBucket(clientKey, max, windowSec, now);
  if (!clientOutcome.allowed) {
    return clientOutcome;
  }

  const globalOutcome = await consumeMcpBucket(globalKey, globalMax, windowSec, now);
  if (!globalOutcome.allowed) {
    return globalOutcome;
  }

  return {
    ...clientOutcome,
    remaining: Math.min(clientOutcome.remaining, globalOutcome.remaining),
  };
}

function rateLimitHeaders(rl: RateLimitOutcome): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(rl.limit),
    "X-RateLimit-Remaining": String(rl.remaining),
    "X-RateLimit-Reset": String(rl.resetAt),
  };
  if (!rl.allowed) {
    headers["Retry-After"] = String(rl.retryAfterSec);
  }
  return headers;
}

export async function GET() {
  return NextResponse.json({
    name: "rebuildable-mcp",
    version: "1.1.0",
    protocolVersion: "2024-11-05",
    transport: "http-jsonrpc",
    endpoint: "/api/mcp",
    tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

export async function POST(req: NextRequest) {
  const rl = await checkMcpRateLimit(req);
  const headers = rateLimitHeaders(rl);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32029,
          message: `Rate limit exceeded (${rl.limit} requests per window). Retry after ${rl.retryAfterSec}s.`,
        },
      },
      { status: 429, headers },
    );
  }

  const body = await req.json().catch(() => null);
  if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return NextResponse.json(
      { jsonrpc: "2.0", id: body?.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC request" } },
      { status: 400, headers },
    );
  }
  const { id, method, params } = body;

  if (method === "initialize") {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "rebuildable", version: "1.1.0" },
        },
      },
      { headers },
    );
  }
  if (method === "ping" || method === "notifications/initialized") {
    return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, result: {} }, { headers });
  }
  if (method === "tools/list") {
    return NextResponse.json({ jsonrpc: "2.0", id, result: { tools: TOOLS } }, { headers });
  }
  if (method === "tools/call") {
    try {
      const data = await callTool(String(params?.name || ""), (params?.arguments ?? {}) as Record<string, unknown>);
      const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
      return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } }, { headers });
    } catch (e) {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          result: { isError: true, content: [{ type: "text", text: e instanceof Error ? e.message : "Tool error" }] },
        },
        { headers },
      );
    }
  }
  return NextResponse.json(
    { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } },
    { status: 404, headers },
  );
}
