import { NextResponse } from "next/server";
import { loadLatestEvalReport } from "@/lib/evals";

export const dynamic = "force-dynamic";

export async function GET() {
  const report = loadLatestEvalReport();
  return NextResponse.json(report, {
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      "X-Rebuildable-Eval-Version": String(report.version),
      "X-Rebuildable-Eval-Tests": String(report.groundingStress.total),
    },
  });
}
