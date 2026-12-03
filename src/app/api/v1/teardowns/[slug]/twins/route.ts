import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { Teardown } from "@/lib/schema";
import { findArchitecturalTwins } from "@/lib/similarity";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const rawLimit = Number(req.nextUrl.searchParams.get("limit") ?? "3");
  const limit = Number.isFinite(rawLimit) ? Math.min(10, Math.max(1, Math.floor(rawLimit))) : 3;

  const c = await db();
  const r = await c.execute("SELECT data FROM teardowns");
  const all = r.rows.map((row) => JSON.parse(String(row.data)) as Teardown);

  const target = all.find((t) => t.slug === slug);
  if (!target) {
    return NextResponse.json({ error: "Teardown not found" }, { status: 404 });
  }

  const twins = findArchitecturalTwins(target, all, limit);
  return NextResponse.json({ slug, twins });
}
