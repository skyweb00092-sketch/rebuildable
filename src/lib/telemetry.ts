import "server-only";
import { db, nowIso } from "./db";
import { resolveProvider } from "./engine";
import { recentChanges } from "./repo";

export async function recordStageMetric(input: {
  jobId: string;
  stage: string;
  durationMs: number;
  ok: boolean;
  provider?: string;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
}) {
  const c = await db();
  await c.execute({
    sql: `INSERT INTO stage_metrics (job_id, stage, duration_ms, ok, provider, tokens_in, tokens_out, cost_usd, created_at)
          VALUES (?,?,?,?,?,?,?,?,?)`,
    args: [
      input.jobId,
      input.stage,
      Math.max(0, Math.round(input.durationMs)),
      input.ok ? 1 : 0,
      input.provider ?? null,
      input.tokensIn ?? 0,
      input.tokensOut ?? 0,
      input.costUsd ?? 0,
      nowIso(),
    ],
  });
}

export async function recordCronRun(kind: string, checked: number, updated: number, summary: string) {
  const c = await db();
  await c.execute({
    sql: "INSERT INTO cron_runs (kind, checked, updated, summary, created_at) VALUES (?,?,?,?,?)",
    args: [kind, checked, updated, summary, nowIso()],
  });
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export type StageStat = {
  stage: string;
  runs: number;
  successRatePct: number;
  p50Ms: number;
  p95Ms: number;
  totalTokens: number;
  totalCostUsd: number;
};

export type TelemetrySnapshot = {
  status: "ok";
  generatedAt: string;
  dbMode: "turso" | "local-sqlite";
  provider: string;
  model: string;
  counts: {
    teardowns: number;
    versions: number;
    jobsTotal: number;
    jobsDone: number;
    jobsErrored: number;
    jobSuccessRatePct: number | null;
    cachedChecks: number;
    buildLogs: number;
    watchedSlugs: number;
  };
  stages: StageStat[];
  recentJobs: { id: string; input: string; slug: string | null; status: string; mode: string | null; attempts: number; updatedAt: string }[];
  cronRuns: { id: number; kind: string; checked: number; updated: number; summary: string | null; createdAt: string }[];
  recentDiffs: Awaited<ReturnType<typeof recentChanges>>;
};

export async function getTelemetrySnapshot(): Promise<TelemetrySnapshot> {
  const c = await db();
  const [td, ver, jobsAll, cacheN, logsN, watchN, metricsRows, recentJobRows, cronRows, diffs] = await Promise.all([
    c.execute("SELECT COUNT(*) AS n FROM teardowns"),
    c.execute("SELECT COUNT(*) AS n FROM teardown_versions"),
    c.execute("SELECT status, COUNT(*) AS n FROM jobs GROUP BY status"),
    c.execute("SELECT COUNT(*) AS n FROM stack_checks"),
    c.execute("SELECT COUNT(*) AS n FROM build_logs"),
    c.execute("SELECT COUNT(DISTINCT slug) AS n FROM watchlist"),
    c.execute("SELECT stage, duration_ms, ok, tokens_in, tokens_out, cost_usd FROM stage_metrics ORDER BY id DESC LIMIT 1000"),
    c.execute("SELECT id, input, slug, status, mode, attempts, updated_at FROM jobs ORDER BY updated_at DESC LIMIT 12"),
    c.execute("SELECT id, kind, checked, updated, summary, created_at FROM cron_runs ORDER BY id DESC LIMIT 10"),
    recentChanges(undefined, 8),
  ]);

  let jobsTotal = 0, jobsDone = 0, jobsErrored = 0;
  for (const r of jobsAll.rows) {
    const n = Number(r.n);
    jobsTotal += n;
    if (String(r.status) === "done") jobsDone += n;
    if (String(r.status) === "error") jobsErrored += n;
  }
  const finished = jobsDone + jobsErrored;

  const byStage = new Map<string, { durs: number[]; ok: number; total: number; tokens: number; cost: number }>();
  for (const r of metricsRows.rows) {
    const s = String(r.stage);
    const cur = byStage.get(s) ?? { durs: [], ok: 0, total: 0, tokens: 0, cost: 0 };
    cur.durs.push(Number(r.duration_ms));
    cur.total += 1;
    if (Number(r.ok) === 1) cur.ok += 1;
    cur.tokens += Number(r.tokens_in) + Number(r.tokens_out);
    cur.cost += Number(r.cost_usd);
    byStage.set(s, cur);
  }

  const stageOrder = ["robots", "fetch", "analyze", "ground", "save"];
  const stages: StageStat[] = [...byStage.entries()]
    .sort((a, b) => {
      const ia = stageOrder.indexOf(a[0]);
      const ib = stageOrder.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(([stage, v]) => {
      const sorted = [...v.durs].sort((x, y) => x - y);
      return {
        stage,
        runs: v.total,
        successRatePct: Math.round((v.ok / Math.max(1, v.total)) * 100),
        p50Ms: percentile(sorted, 50),
        p95Ms: percentile(sorted, 95),
        totalTokens: v.tokens,
        totalCostUsd: Math.round(v.cost * 10000) / 10000,
      };
    });

  const prov = resolveProvider();
  return {
    status: "ok",
    generatedAt: nowIso(),
    dbMode: process.env.DATABASE_URL?.startsWith("libsql://") ? "turso" : "local-sqlite",
    provider: prov.provider,
    model: prov.modelId,
    counts: {
      teardowns: Number(td.rows[0].n),
      versions: Number(ver.rows[0].n),
      jobsTotal,
      jobsDone,
      jobsErrored,
      jobSuccessRatePct: finished > 0 ? Math.round((jobsDone / finished) * 100) : null,
      cachedChecks: Number(cacheN.rows[0].n),
      buildLogs: Number(logsN.rows[0].n),
      watchedSlugs: Number(watchN.rows[0].n),
    },
    stages,
    recentJobs: recentJobRows.rows.map((r) => ({
      id: String(r.id),
      input: String(r.input),
      slug: r.slug ? String(r.slug) : null,
      status: String(r.status),
      mode: r.mode ? String(r.mode) : null,
      attempts: Number(r.attempts || 1),
      updatedAt: String(r.updated_at),
    })),
    cronRuns: cronRows.rows.map((r) => ({
      id: Number(r.id),
      kind: String(r.kind),
      checked: Number(r.checked),
      updated: Number(r.updated),
      summary: r.summary ? String(r.summary) : null,
      createdAt: String(r.created_at),
    })),
    recentDiffs: diffs,
  };
}
