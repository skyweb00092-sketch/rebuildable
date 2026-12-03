import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { resolveProvider } from "@/lib/engine";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  try {
    const c = await db();
    const r = await c.execute("SELECT COUNT(*) AS n FROM teardowns");
    const teardowns = Number(r.rows[0].n);
    const prov = resolveProvider();
    return NextResponse.json({
      status: "ok",
      db: "connected",
      dbMode: process.env.DATABASE_URL?.startsWith("libsql://") ? "turso" : "local-sqlite",
      teardowns,
      llmProvider: prov.provider,
      llmModel: prov.modelId,
      latencyMs: Date.now() - started,
      timestamp: new Date().toISOString(),
    });
  } catch (e) {
    return NextResponse.json(
      { status: "error", error: e instanceof Error ? e.message : "Database unavailable" },
      { status: 503 },
    );
  }
}
