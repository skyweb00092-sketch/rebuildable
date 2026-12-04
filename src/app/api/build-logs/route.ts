import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addBuildLog, calibration, listBuildLogs, rateLimit } from "@/lib/repo";
import { getRateLimitKeys } from "@/lib/client-ip";

const PostSchema = z.object({
  slug: z.string().min(1).max(60),
  author: z.string().trim().min(1).max(60),
  tier: z.enum(["core", "mvp", "parity"]),
  teamSize: z.coerce.number().int().min(1).max(50),
  daysActual: z.coerce.number().min(0.5).max(1500),
  stack: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(600).optional(),
  link: z.string().trim().url().max(240).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug") || undefined;
  const [logs, cal] = await Promise.all([listBuildLogs(slug), calibration(slug)]);
  return NextResponse.json({ calibration: cal, logs });
}

export async function POST(req: NextRequest) {
  const { clientKey, globalKey } = getRateLimitKeys(req, "log");
  if (!(await rateLimit(clientKey, 10, 3600)) || !(await rateLimit(globalKey, 60, 3600))) {
    return NextResponse.json({ error: "Rate limit reached. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = PostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, { status: 400 });
  }
  try {
    await addBuildLog({ ...parsed.data, link: parsed.data.link || undefined });
    const [logs, cal] = await Promise.all([listBuildLogs(parsed.data.slug), calibration(parsed.data.slug)]);
    return NextResponse.json({ ok: true, calibration: cal, logs }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to save build log" }, { status: 400 });
  }
}
