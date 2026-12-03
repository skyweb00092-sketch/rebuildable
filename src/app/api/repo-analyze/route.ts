import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/repo";
import { analyzeGitHubRepo, parseGitHubRepo, RepoAnalyzerError } from "@/lib/repo-analyzer";

const CACHE_TTL_MS = 3600_000;

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!(await rateLimit(`repo:${ip}`, 30, 3600))) {
    return NextResponse.json({ error: "Rate limit reached (30 repo analyses/hour)." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const raw = typeof body?.repo === "string" ? body.repo.trim() : "";
  if (!raw) {
    return NextResponse.json({ error: "Enter a GitHub repository (e.g. calcom/cal.com)." }, { status: 400 });
  }

  const parsed = parseGitHubRepo(raw);
  if (!parsed) {
    return NextResponse.json(
      { error: 'Invalid GitHub repository format. Use "owner/repo" or a github.com URL.' },
      { status: 400 },
    );
  }

  const cacheKey = `gh:${parsed.owner.toLowerCase()}/${parsed.repo.toLowerCase()}`;
  const c = await db();
  const force = Boolean(body?.force);

  if (!force) {
    const cached = await c.execute({
      sql: "SELECT data, checked_at FROM stack_checks WHERE host = ?",
      args: [cacheKey],
    });
    if (cached.rows.length) {
      const ageMs = Date.now() - Date.parse(String(cached.rows[0].checked_at));
      if (Number.isFinite(ageMs) && ageMs < CACHE_TTL_MS) {
        return NextResponse.json({ ...JSON.parse(String(cached.rows[0].data)), cached: true });
      }
    }
  }

  try {
    const report = await analyzeGitHubRepo(`${parsed.owner}/${parsed.repo}`);
    await c.execute({
      sql: "INSERT OR REPLACE INTO stack_checks (host, data, checked_at) VALUES (?,?,?)",
      args: [cacheKey, JSON.stringify(report), report.analyzedAt],
    });
    return NextResponse.json({ ...report, cached: false });
  } catch (e) {
    if (e instanceof RepoAnalyzerError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not analyze repository" },
      { status: 422 },
    );
  }
}
