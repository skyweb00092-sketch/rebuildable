import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/repo";
import { analyzeGitHubRepoCached, parseGitHubRepo, RepoAnalyzerError } from "@/lib/repo-analyzer";

function getTrustedClientIp(req: NextRequest): string {
  if (process.env.VERCEL === "1") {
    const vercelIp = req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    if (vercelIp) return vercelIp;
    const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (xff) return xff;
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    return "shared";
  }
  if (process.env.TRUST_PROXY === "1") {
    const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (xff) return xff;
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    return "shared";
  }
  // Never trust spoofable proxy headers in direct/local deployments
  return "shared";
}

export async function POST(req: NextRequest) {
  const ip = getTrustedClientIp(req);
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

  const force = Boolean(body?.force);

  try {
    const { report, cached } = await analyzeGitHubRepoCached(`${parsed.owner}/${parsed.repo}`, {
      force,
    });
    return NextResponse.json({ ...report, cached });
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
