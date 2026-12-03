import { NextResponse } from "next/server";
import { getTelemetrySnapshot } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

export async function GET() {
  const snap = await getTelemetrySnapshot();
  const sanitized = {
    ...snap,
    recentJobs: snap.recentJobs.map((j) => ({
      idPrefix: j.id.slice(0, 8),
      slug: j.status === "done" && j.slug ? j.slug : null,
      status: j.status,
      mode: j.mode,
      attempts: j.attempts,
      updatedAt: j.updatedAt,
    })),
  };
  return NextResponse.json(sanitized);
}
