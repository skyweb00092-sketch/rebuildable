import { NextResponse } from "next/server";
import { calibration, getTeardown, listBuildLogs, listVersions } from "@/lib/repo";
import { DIFFICULTY_LABELS, difficultyIndex, groundingRatio, lockInBreakdown, lockInLabel, lockInScore, overallScore, scoreExplanation, tierDays } from "@/lib/scoring";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTeardown(slug);
  if (!t) return NextResponse.json({ error: "Teardown not found" }, { status: 404 });
  const [versions, logs, cal] = await Promise.all([listVersions(slug), listBuildLogs(slug), calibration(slug)]);
  const score = overallScore(t);
  const lock = lockInScore(t);
  return NextResponse.json({
    teardown: t,
    computed: {
      score,
      label: DIFFICULTY_LABELS[score],
      difficultyIndex: difficultyIndex(t),
      explanation: scoreExplanation(t),
      timelines: {
        core: tierDays(t, "core"),
        mvp: tierDays(t, "mvp"),
        parity: tierDays(t, "parity"),
      },
      portability: { score: lock, label: lockInLabel(lock), breakdown: lockInBreakdown(t) },
      groundingRatio: Math.round(groundingRatio(t) * 100),
    },
    calibration: cal,
    versions,
    buildLogs: logs,
  });
}
