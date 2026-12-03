import { NextResponse } from "next/server";
import { getTelemetrySnapshot } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

export async function GET() {
  const snap = await getTelemetrySnapshot();
  return NextResponse.json(snap);
}
