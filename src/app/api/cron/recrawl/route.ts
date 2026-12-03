import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createJob } from "@/lib/engine";
import { recordCronRun } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

/**
 * Scheduled re-crawl cron endpoint (Vercel Cron or external scheduler).
 * Picks up to `limit` stalest watched (or indexed) products and queues fresh research jobs
 * so version diffs accumulate automatically over time.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const limit = Math.max(1, Math.min(5, Number(req.nextUrl.searchParams.get("limit") || 2)));
  const dryRun = req.nextUrl.searchParams.get("dry") === "1";

  const c = await db();
  // Prefer watched teardowns first, ordered by oldest updated_at
  const watched = await c.execute({
    sql: `SELECT t.slug, t.data, t.updated_at FROM teardowns t
          LEFT JOIN watchlist w ON w.slug = t.slug
          GROUP BY t.slug
          ORDER BY COUNT(w.slug) DESC, t.updated_at ASC
          LIMIT ?`,
    args: [limit],
  });

  const targets = watched.rows.map((r) => {
    const parsed = JSON.parse(String(r.data)) as { domain: string; name: string };
    return { slug: String(r.slug), domain: parsed.domain, name: parsed.name, updatedAt: String(r.updated_at) };
  });

  if (dryRun) {
    return NextResponse.json({ ok: true, dryRun: true, selected: targets });
  }

  const queued: { slug: string; jobId: string }[] = [];
  for (const t of targets) {
    const jobId = await createJob(t.domain);
    queued.push({ slug: t.slug, jobId });
  }

  const summary = queued.length
    ? `Queued ${queued.length} re-crawl job(s): ${queued.map((q) => q.slug).join(", ")}`
    : "No targets eligible";
  await recordCronRun("recrawl", targets.length, queued.length, summary);

  return NextResponse.json({ ok: true, checked: targets.length, queued });
}
