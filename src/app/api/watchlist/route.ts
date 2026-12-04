import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getWatchlist,
  listRepoAlerts,
  listWatchedRepos,
  rateLimit,
  recentChanges,
  recordRepoSnapshot,
  toggleWatch,
  unwatchRepo,
  watchRepo,
} from "@/lib/repo";
import { analyzeGitHubRepoCached, RepoAnalyzerError } from "@/lib/repo-analyzer";
import { getRateLimitKeys } from "@/lib/client-ip";

const COOKIE = "rb_device";

function readOrCreateDevice(req: NextRequest): { id: string; isNew: boolean } {
  const existing = req.cookies.get(COOKIE)?.value;
  if (existing && /^[a-f0-9-]{16,64}$/i.test(existing)) return { id: existing, isNew: false };
  return { id: crypto.randomUUID(), isNew: true };
}

export async function GET(req: NextRequest) {
  const { id, isNew } = readOrCreateDevice(req);
  const [repos, slugs, alerts] = await Promise.all([
    listWatchedRepos(id),
    getWatchlist(id),
    listRepoAlerts({ deviceId: id, limit: 30 }),
  ]);
  const changes = slugs.length ? await recentChanges(slugs, 20) : [];
  const res = NextResponse.json({ repos, alerts, slugs, changes, feedUrl: "/api/watchlist/feed.xml" });
  if (isNew) {
    res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return res;
}

export async function POST(req: NextRequest) {
  const { clientKey, globalKey } = getRateLimitKeys(req, "watch");
  const [clientOk, globalOk] = await Promise.all([
    rateLimit(clientKey, 15, 60),
    rateLimit(globalKey, 60, 60),
  ]);
  if (!clientOk || !globalOk) {
    return NextResponse.json(
      { error: "Watchlist rate limit reached. Wait a minute before checking more repositories." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  const { id } = readOrCreateDevice(req);
  const body = await req.json().catch(() => null);

  // Primary workflow: GitHub Repo Watch Loop
  const repoInput = typeof body?.repo === "string" ? body.repo.trim() : "";
  if (repoInput) {
    const action = typeof body?.action === "string" ? body.action.toLowerCase() : "toggle";

    if (action === "remove") {
      await unwatchRepo(id, repoInput);
      const [repos, alerts] = await Promise.all([listWatchedRepos(id), listRepoAlerts({ deviceId: id, limit: 30 })]);
      const res = NextResponse.json({ watching: false, repo: repoInput, repos, alerts });
      res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
      return res;
    }

    const existing = await listWatchedRepos(id);
    const already = existing.find((r) => r.repo.toLowerCase() === repoInput.toLowerCase());
    if (action === "toggle" && already) {
      await unwatchRepo(id, already.repo);
      const [repos, alerts] = await Promise.all([listWatchedRepos(id), listRepoAlerts({ deviceId: id, limit: 30 })]);
      const res = NextResponse.json({ watching: false, repo: already.repo, repos, alerts });
      res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
      return res;
    }

    try {
      // Reuse shared 6h DB cache unless user explicitly clicks "Check now" (refresh)
      const { report, cached } = await analyzeGitHubRepoCached(repoInput, { force: action === "refresh" });
      await watchRepo(id, report.fullName);
      const snapshot = await recordRepoSnapshot(report);
      const [repos, alerts] = await Promise.all([listWatchedRepos(id), listRepoAlerts({ deviceId: id, limit: 30 })]);
      const res = NextResponse.json({ watching: true, repo: report.fullName, cached, snapshot, repos, alerts });
      res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
      return res;
    } catch (e) {
      const status = e instanceof RepoAnalyzerError ? e.status : 400;
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "Could not analyze repository" },
        { status },
      );
    }
  }

  // Secondary compatibility: teardown slug watch (no unbacked email capture)
  const slug = typeof body?.slug === "string" ? body.slug.trim().toLowerCase() : "";
  if (!slug) return NextResponse.json({ error: "Provide `repo` (owner/name) or `slug`." }, { status: 400 });
  const watching = await toggleWatch(id, slug);
  const slugs = await getWatchlist(id);
  const res = NextResponse.json({ watching, slugs });
  res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
