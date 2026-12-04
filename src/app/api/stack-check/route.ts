import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/repo";
import { normalizeTargetUrl } from "@/lib/fetcher";
import { checkStack } from "@/lib/stack-detector";
import { getRateLimitKeys } from "@/lib/client-ip";

export async function POST(req: NextRequest) {
  const { clientKey, globalKey } = getRateLimitKeys(req, "stack");
  if (!(await rateLimit(clientKey, 30, 3600)) || !(await rateLimit(globalKey, 120, 3600))) {
    return NextResponse.json({ error: "Rate limit reached (30 checks/hour)." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const raw = typeof body?.url === "string" ? body.url.trim() : "";
  if (!raw) return NextResponse.json({ error: "Enter a website URL or domain." }, { status: 400 });

  let host: string;
  try {
    host = normalizeTargetUrl(raw).hostname.replace(/^www\./, "").toLowerCase();
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid URL" }, { status: 400 });
  }

  const c = await db();
  const force = Boolean(body?.force);
  if (!force) {
    const cached = await c.execute({ sql: "SELECT data, checked_at FROM stack_checks WHERE host = ?", args: [host] });
    if (cached.rows.length) {
      const ageMs = Date.now() - Date.parse(String(cached.rows[0].checked_at));
      if (ageMs < 3600_000) {
        return NextResponse.json({ ...JSON.parse(String(cached.rows[0].data)), cached: true });
      }
    }
  }

  try {
    const report = await checkStack(raw);
    await c.execute({
      sql: "INSERT OR REPLACE INTO stack_checks (host, data, checked_at) VALUES (?,?,?)",
      args: [host, JSON.stringify(report), report.checkedAt],
    });
    return NextResponse.json({ ...report, cached: false });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not inspect site" }, { status: 422 });
  }
}
