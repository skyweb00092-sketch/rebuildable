import { NextRequest, NextResponse } from "next/server";
import { listSummaries, rateLimit } from "@/lib/repo";
import { createJob, resolveProvider } from "@/lib/engine";
import { getRateLimitKeys } from "@/lib/client-ip";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") || "").trim().toLowerCase();
  const category = (sp.get("category") || "").trim().toLowerCase();
  const score = sp.get("score") ? Number(sp.get("score")) : null;
  const sort = sp.get("sort") || "curated";

  let items = await listSummaries();
  if (q) {
    items = items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.slug.includes(q) ||
        i.domain.toLowerCase().includes(q) ||
        i.tagline.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );
  }
  if (category && category !== "all") {
    items = items.filter((i) => i.category.toLowerCase() === category);
  }
  if (score && score >= 1 && score <= 5) {
    items = items.filter((i) => i.score === score);
  }

  if (sort === "easiest") items = [...items].sort((a, b) => a.score - b.score || a.mvpDays[0] - b.mvpDays[0]);
  else if (sort === "hardest") items = [...items].sort((a, b) => b.score - a.score || b.mvpDays[1] - a.mvpDays[1]);
  else if (sort === "name") items = [...items].sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === "portable") items = [...items].sort((a, b) => (b.lockInScore ?? -1) - (a.lockInScore ?? -1));

  return NextResponse.json({
    count: items.length,
    provider: resolveProvider().provider,
    teardowns: items,
  });
}

export async function POST(req: NextRequest) {
  const { clientKey, globalKey } = getRateLimitKeys(req, "gen");
  const [clientOk, globalOk] = await Promise.all([
    rateLimit(clientKey, 10, 3600),
    rateLimit(globalKey, 40, 3600),
  ]);
  if (!clientOk || !globalOk) {
    return NextResponse.json({ error: "Rate limit reached (10 generations/hour). Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const input = typeof body?.input === "string" ? body.input.trim() : typeof body?.url === "string" ? body.url.trim() : "";
  if (!input || input.length > 200) {
    return NextResponse.json({ error: "Provide a valid product URL or name in `input`." }, { status: 400 });
  }
  const prov = resolveProvider();
  if (prov.provider === "heuristic" && process.env.ALLOW_HEURISTIC_GENERATE !== "1") {
    return NextResponse.json(
      {
        error:
          "Public heuristic generation is paused while no LLM API key is configured. Curated teardowns remain available, or try live GitHub Fork-Readiness at /tools/fork-readiness.",
        code: "HEURISTIC_PAUSED",
      },
      { status: 503 },
    );
  }
  try {
    const jobId = await createJob(input);
    return NextResponse.json({ jobId, provider: prov.provider, model: prov.modelId, streamUrl: `/api/jobs/${jobId}/stream` }, { status: 202 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to start job";
    const status = /protected against anonymous overwrite/i.test(msg)
      ? 409
      : /daily generation cap/i.test(msg)
        ? 429
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
