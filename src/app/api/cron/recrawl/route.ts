import { NextRequest, NextResponse } from "next/server";
import { listAllWatchedRepoNames, recordRepoSnapshot } from "@/lib/repo";
import { analyzeGitHubRepoCached } from "@/lib/repo-analyzer";
import { recordCronRun } from "@/lib/telemetry";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled weekly repo-watch cron endpoint (Vercel Cron or external scheduler).
 * Fails closed: ALWAYS returns 401 when CRON_SECRET is unset or does not match Bearer token.
 * Refreshes up to `limit` stalest watched GitHub repositories, records dated snapshots,
 * and stores diffs (license, velocity, bus factor, release changes) + digest alerts.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json(
      { error: "Unauthorized: CRON_SECRET must be configured and supplied via Authorization: Bearer <secret>." },
      { status: 401 },
    );
  }

  const limit = Math.max(1, Math.min(5, Number(req.nextUrl.searchParams.get("limit") || 5)));
  const dryRun = req.nextUrl.searchParams.get("dry") === "1";

  const repos = await listAllWatchedRepoNames(limit);

  if (dryRun) {
    return NextResponse.json({ ok: true, dryRun: true, kind: "repo_watch", selected: repos });
  }

  const checked: { repo: string; score: number; license: string; diffCount: number }[] = [];
  const errors: { repo: string; error: string }[] = [];

  for (const repo of repos) {
    try {
      const { report } = await analyzeGitHubRepoCached(repo, { force: true });
      const snap = await recordRepoSnapshot(report);
      checked.push({
        repo: snap.repo,
        score: snap.score,
        license: snap.license,
        diffCount: snap.diffs.length,
      });
    } catch (e) {
      errors.push({ repo, error: e instanceof Error ? e.message : "Failed to refresh repo" });
    }
  }

  const changedCount = checked.filter((c) => c.diffCount > 0).length;
  const summary = checked.length
    ? `Checked ${checked.length} watched repo(s); ${changedCount} had new diffs${errors.length ? ` (${errors.length} error(s))` : ""}`
    : "No watched repositories eligible";
  await recordCronRun("repo_watch", repos.length, changedCount, summary);

  return NextResponse.json({ ok: true, kind: "repo_watch", checked, errors });
}
