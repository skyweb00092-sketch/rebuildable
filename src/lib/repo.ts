import "server-only";
import { cache } from "react";
import fs from "node:fs";
import path from "node:path";
import { db, nowIso } from "./db";
import { TeardownSchema, type Teardown, type TeardownSummary } from "./schema";
import { summarize, overallScore, difficultyIndex, tierDays } from "./scoring";
import { diffTeardowns, type Change } from "./diff";
import { toIndexRow, type IndexRow } from "./index-row";
import type { RepoReadinessReport } from "./repo-analyzer";

/* ---------------- Curated slug protection ---------------- */

let _curatedSet: Set<string> | null = null;
export function curatedSlugSet(): Set<string> {
  if (!_curatedSet) {
    const dir = path.join(process.cwd(), "data", "seed");
    const slugs = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "").toLowerCase())
      : [];
    _curatedSet = new Set(slugs);
  }
  return _curatedSet;
}

export function isCuratedSlug(slug: string): boolean {
  return curatedSlugSet().has(slug.trim().toLowerCase());
}

/* ---------------- Teardowns ---------------- */

export const listSummaries = cache(async (): Promise<TeardownSummary[]> => {
  const c = await db();
  const r = await c.execute("SELECT data, views FROM teardowns ORDER BY name ASC");
  return r.rows.map((row) => summarize(JSON.parse(String(row.data)) as Teardown, Number(row.views)));
});

export const listIndexRows = cache(async (): Promise<IndexRow[]> => {
  const c = await db();
  const r = await c.execute("SELECT data, views FROM teardowns ORDER BY name ASC");
  return r.rows.map((row) => toIndexRow(JSON.parse(String(row.data)) as Teardown, Number(row.views)));
});

export const getTeardown = cache(async (slug: string): Promise<(Teardown & { views: number }) | null> => {
  const c = await db();
  const r = await c.execute({ sql: "SELECT data, views FROM teardowns WHERE slug = ?", args: [slug] });
  if (!r.rows.length) return null;
  return { ...(JSON.parse(String(r.rows[0].data)) as Teardown), views: Number(r.rows[0].views) };
});

export async function listSlugs(): Promise<string[]> {
  const c = await db();
  const r = await c.execute("SELECT slug FROM teardowns");
  return r.rows.map((x) => String(x.slug));
}

export async function incrementViews(slug: string) {
  const c = await db();
  await c.execute({ sql: "UPDATE teardowns SET views = views + 1 WHERE slug = ?", args: [slug] });
}

/** Insert or update a teardown, recording a version with a computed diff. Curated slugs are protected unless explicitly authorized. */
export async function upsertTeardown(
  input: Teardown,
  reason: string,
  opts?: { allowCuratedOverwrite?: boolean },
): Promise<{ teardown: Teardown; changes: Change[] }> {
  const c = await db();
  const existing = await getTeardownUncached(input.slug);
  if (existing && (existing.mode === "curated" || isCuratedSlug(input.slug)) && !opts?.allowCuratedOverwrite) {
    throw new Error(`Curated teardown "${input.slug}" is protected against anonymous overwrite.`);
  }
  const now = nowIso();
  const version = existing ? existing.version + 1 : 1;
  const t = TeardownSchema.parse({ ...input, version });
  const changes = existing ? diffTeardowns(existing, t) : [];
  if (existing) {
    await c.execute({
      sql: `UPDATE teardowns SET name=?, category=?, score=?, difficulty_index=?, data=?, version=?, updated_at=? WHERE slug=?`,
      args: [t.name, t.category, overallScore(t), difficultyIndex(t), JSON.stringify(t), version, now, t.slug],
    });
  } else {
    await c.execute({
      sql: `INSERT INTO teardowns (slug,name,category,score,difficulty_index,data,version,views,created_at,updated_at) VALUES (?,?,?,?,?,?,?,0,?,?)`,
      args: [t.slug, t.name, t.category, overallScore(t), difficultyIndex(t), JSON.stringify(t), version, now, now],
    });
  }
  await c.execute({
    sql: `INSERT INTO teardown_versions (slug,version,data,changes,reason,created_at) VALUES (?,?,?,?,?,?)`,
    args: [t.slug, version, JSON.stringify(t), JSON.stringify(changes), reason, now],
  });
  return { teardown: t, changes };
}

async function getTeardownUncached(slug: string): Promise<Teardown | null> {
  const c = await db();
  const r = await c.execute({ sql: "SELECT data FROM teardowns WHERE slug = ?", args: [slug] });
  return r.rows.length ? (JSON.parse(String(r.rows[0].data)) as Teardown) : null;
}

export type VersionRow = { version: number; reason: string | null; createdAt: string; changes: Change[] };

export async function listVersions(slug: string): Promise<VersionRow[]> {
  const c = await db();
  const r = await c.execute({ sql: "SELECT version, reason, created_at, changes FROM teardown_versions WHERE slug = ? ORDER BY version DESC", args: [slug] });
  return r.rows.map((x) => ({ version: Number(x.version), reason: x.reason ? String(x.reason) : null, createdAt: String(x.created_at), changes: JSON.parse(String(x.changes)) }));
}

/** Recent changes across all teardowns (for the watchlist / changelog feed). */
export async function recentChanges(slugs?: string[], limit = 30) {
  const c = await db();
  const where = slugs && slugs.length ? `WHERE v.slug IN (${slugs.map(() => "?").join(",")})` : "";
  const r = await c.execute({
    sql: `SELECT v.slug, v.version, v.reason, v.created_at, v.changes, t.name FROM teardown_versions v JOIN teardowns t ON t.slug = v.slug ${where} ORDER BY v.created_at DESC LIMIT ?`,
    args: [...(slugs ?? []), limit],
  });
  return r.rows.map((x) => ({ slug: String(x.slug), name: String(x.name), version: Number(x.version), reason: x.reason ? String(x.reason) : null, createdAt: String(x.created_at), changes: JSON.parse(String(x.changes)) as Change[] }));
}

/* ---------------- Watchlist ---------------- */

export async function getWatchlist(deviceId: string): Promise<string[]> {
  const c = await db();
  const r = await c.execute({ sql: "SELECT slug FROM watchlist WHERE device_id = ? ORDER BY created_at DESC", args: [deviceId] });
  return r.rows.map((x) => String(x.slug));
}

export async function toggleWatch(deviceId: string, slug: string, email?: string): Promise<boolean> {
  const c = await db();
  const r = await c.execute({ sql: "SELECT 1 FROM watchlist WHERE device_id = ? AND slug = ?", args: [deviceId, slug] });
  if (r.rows.length) {
    await c.execute({ sql: "DELETE FROM watchlist WHERE device_id = ? AND slug = ?", args: [deviceId, slug] });
    return false;
  }
  await c.execute({ sql: "INSERT INTO watchlist (device_id, slug, email, created_at) VALUES (?,?,?,?)", args: [deviceId, slug, email ?? null, nowIso()] });
  return true;
}

/* ---------------- Build logs (community calibration) ---------------- */

export type BuildLog = { id: number; slug: string; author: string; tier: string; teamSize: number; daysActual: number; estimateMid: number; stack: string | null; notes: string | null; link: string | null; createdAt: string };

export async function listBuildLogs(slug?: string): Promise<BuildLog[]> {
  const c = await db();
  const r = await c.execute({
    sql: `SELECT * FROM build_logs WHERE approved = 1 ${slug ? "AND slug = ?" : ""} ORDER BY created_at DESC LIMIT 200`,
    args: slug ? [slug] : [],
  });
  return r.rows.map((x) => ({
    id: Number(x.id), slug: String(x.slug), author: String(x.author), tier: String(x.tier), teamSize: Number(x.team_size),
    daysActual: Number(x.days_actual), estimateMid: Number(x.estimate_mid), stack: x.stack ? String(x.stack) : null,
    notes: x.notes ? String(x.notes) : null, link: x.link ? String(x.link) : null, createdAt: String(x.created_at),
  }));
}

export async function addBuildLog(input: { slug: string; author: string; tier: "core" | "mvp" | "parity"; teamSize: number; daysActual: number; stack?: string; notes?: string; link?: string }) {
  const t = await getTeardownUncached(input.slug);
  if (!t) throw new Error("Unknown teardown");
  const [lo, hi] = tierDays(t, input.tier);
  const c = await db();
  // person-days normalised to "1 developer" so the ratio compares like with like
  await c.execute({
    sql: `INSERT INTO build_logs (slug,author,tier,team_size,days_actual,estimate_mid,stack,notes,link,approved,created_at) VALUES (?,?,?,?,?,?,?,?,?,1,?)`,
    args: [input.slug, input.author, input.tier, input.teamSize, input.daysActual, (lo + hi) / 2, input.stack ?? null, input.notes ?? null, input.link ?? null, nowIso()],
  });
}

export type Calibration = { n: number; ratio: number | null; label: string };

/** Median of (actual person-days / estimate midpoint). Global and per-teardown. */
export async function calibration(slug?: string): Promise<Calibration> {
  const logs = await listBuildLogs(slug);
  const ratios = logs.map((l) => (l.daysActual * l.teamSize) / Math.max(1, l.estimateMid)).filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!ratios.length) return { n: 0, ratio: null, label: "No build logs yet" };
  const mid = Math.floor(ratios.length / 2);
  const median = ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;
  const r = Math.round(median * 100) / 100;
  return { n: ratios.length, ratio: r, label: r > 1.05 ? `Builders took ${r}× our estimate` : r < 0.95 ? `Builders finished in ${r}× our estimate` : "Builders matched our estimate" };
}

/* ---------------- Rate limiting (atomic) ---------------- */

export async function rateLimit(key: string, max: number, windowSec: number): Promise<boolean> {
  const c = await db();
  const now = Math.floor(Date.now() / 1000);
  const r = await c.execute({
    sql: `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
          ON CONFLICT(key) DO UPDATE SET
            count = CASE WHEN ? - rate_limits.window_start > ? THEN 1 ELSE rate_limits.count + 1 END,
            window_start = CASE WHEN ? - rate_limits.window_start > ? THEN ? ELSE rate_limits.window_start END
          RETURNING count`,
    args: [key, now, now, windowSec, now, windowSec, now],
  });
  const count = Number(r.rows[0]?.count ?? 1);
  return count <= max;
}

/** Atomic global daily cap on live generation jobs to protect LLM API spend. */
export async function checkDailyJobCap(maxPerDay?: number): Promise<{ allowed: boolean; used: number; limit: number }> {
  const limit = Math.max(1, maxPerDay ?? (Number(process.env.MAX_DAILY_JOBS) || 25));
  const dayKey = `global_jobs:${new Date().toISOString().slice(0, 10)}`;
  const c = await db();
  const now = Math.floor(Date.now() / 1000);
  const r = await c.execute({
    sql: `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
          ON CONFLICT(key) DO UPDATE SET count = rate_limits.count + 1
          RETURNING count`,
    args: [dayKey, now],
  });
  const used = Number(r.rows[0]?.count ?? 1);
  return { allowed: used <= limit, used, limit };
}

/* ---------------- GitHub Repo Watch Loop ---------------- */

export type RepoDiffItem = {
  field: "license" | "commercialGate" | "score" | "velocity" | "busFactor" | "release";
  severity: "high" | "medium" | "info";
  change: string;
  impact: string;
};

export type RepoSnapshotRow = {
  id: number;
  repo: string;
  requestedRepo: string | null;
  score: number;
  rawScore: number;
  verdict: string;
  license: string;
  commercialRestricted: boolean;
  commits30d: number;
  topContributorShare: number;
  latestRelease: string | null;
  stars: number;
  forks: number;
  diffs: RepoDiffItem[];
  checkedAt: string;
};

export type WatchedRepoSummary = {
  repo: string;
  addedAt: string;
  latest: RepoSnapshotRow | null;
  history: RepoSnapshotRow[];
};

export function diffRepoSnapshots(
  prev: Pick<RepoSnapshotRow, "license" | "commercialRestricted" | "score" | "commits30d" | "topContributorShare" | "latestRelease">,
  next: Pick<RepoSnapshotRow, "license" | "commercialRestricted" | "score" | "commits30d" | "topContributorShare" | "latestRelease">,
): RepoDiffItem[] {
  const diffs: RepoDiffItem[] = [];
  if (prev.license !== next.license) {
    diffs.push({
      field: "license",
      severity: "high",
      change: `License changed: ${prev.license} → ${next.license}`,
      impact: next.commercialRestricted
        ? "Commercial fork rights are now restricted or unverified — review legal terms before updating your fork."
        : "License metadata changed — confirm attribution and distribution terms still fit your product.",
    });
  } else if (prev.commercialRestricted !== next.commercialRestricted) {
    diffs.push({
      field: "commercialGate",
      severity: "high",
      change: `Commercial gate: ${prev.commercialRestricted ? "restricted" : "open"} → ${next.commercialRestricted ? "restricted" : "open"}`,
      impact: next.commercialRestricted
        ? "This repository is now gated for commercial SaaS forks."
        : "Commercial license gate is now open.",
    });
  }

  const scoreDelta = next.score - prev.score;
  if (Math.abs(scoreDelta) >= 5) {
    diffs.push({
      field: "score",
      severity: scoreDelta < 0 ? "medium" : "info",
      change: `Fork-Readiness score ${scoreDelta > 0 ? "+" : ""}${scoreDelta} (${prev.score} → ${next.score}/100)`,
      impact: scoreDelta < 0
        ? "Overall fork health declined — inspect velocity, maintainer concentration, and license changes."
        : "Overall fork health improved since the previous check.",
    });
  }

  if (prev.commits30d >= 5 && next.commits30d === 0) {
    diffs.push({
      field: "velocity",
      severity: "high",
      change: `Commit velocity stalled: ${prev.commits30d} → 0 commits / 30d`,
      impact: "Upstream maintenance has gone quiet — plan to carry security patches yourself if you fork.",
    });
  } else if (prev.commits30d >= 10 && next.commits30d <= Math.floor(prev.commits30d * 0.6)) {
    diffs.push({
      field: "velocity",
      severity: "medium",
      change: `Commit velocity dropped: ${prev.commits30d} → ${next.commits30d} commits / 30d`,
      impact: "Upstream shipping pace slowed materially — check open issues and recent PR cadence.",
    });
  }

  const busDelta = Math.round((next.topContributorShare - prev.topContributorShare) * 10) / 10;
  if (busDelta >= 10) {
    diffs.push({
      field: "busFactor",
      severity: next.topContributorShare >= 70 ? "high" : "medium",
      change: `Top contributor share rose +${busDelta}% (${prev.topContributorShare}% → ${next.topContributorShare}%)`,
      impact: "Ownership is concentrating around a single maintainer — higher abandonment risk for downstream forks.",
    });
  }

  if (prev.latestRelease !== next.latestRelease && next.latestRelease) {
    diffs.push({
      field: "release",
      severity: "info",
      change: `New release: ${prev.latestRelease || "none"} → ${next.latestRelease}`,
      impact: "Review upstream release notes for breaking schema changes or license updates before pulling.",
    });
  }

  return diffs;
}

function mapSnapshotRow(row: Record<string, unknown>): RepoSnapshotRow {
  return {
    id: Number(row.id),
    repo: String(row.repo),
    requestedRepo: row.requested_repo ? String(row.requested_repo) : null,
    score: Number(row.score),
    rawScore: Number(row.raw_score),
    verdict: String(row.verdict),
    license: String(row.license),
    commercialRestricted: Number(row.commercial_restricted) === 1,
    commits30d: Number(row.commits_30d),
    topContributorShare: Number(row.top_contributor_share),
    latestRelease: row.latest_release ? String(row.latest_release) : null,
    stars: Number(row.stars),
    forks: Number(row.forks),
    diffs: JSON.parse(String(row.diffs || "[]")) as RepoDiffItem[],
    checkedAt: String(row.checked_at),
  };
}

export async function recordRepoSnapshot(report: RepoReadinessReport): Promise<RepoSnapshotRow> {
  const c = await db();
  const prevRes = await c.execute({
    sql: "SELECT * FROM repo_snapshots WHERE LOWER(repo) = LOWER(?) ORDER BY checked_at DESC, id DESC LIMIT 1",
    args: [report.fullName],
  });
  const nextVals = {
    license: report.metrics.licenseSpdx || report.metrics.licenseName || "NONE",
    commercialRestricted: report.commercialGate.restricted,
    score: report.score,
    commits30d: report.metrics.commitsLast30d,
    topContributorShare: report.metrics.topContributorSharePct ?? 0,
    latestRelease: report.metrics.latestRelease?.tag ?? null,
  };
  const diffs: RepoDiffItem[] = prevRes.rows.length
    ? diffRepoSnapshots(mapSnapshotRow(prevRes.rows[0] as Record<string, unknown>), nextVals)
    : [];

  const checkedAt = report.analyzedAt || nowIso();
  const ins = await c.execute({
    sql: `INSERT INTO repo_snapshots
      (repo, requested_repo, score, raw_score, verdict, license, commercial_restricted, commits_30d, top_contributor_share, latest_release, stars, forks, diffs, checked_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      RETURNING *`,
    args: [
      report.fullName,
      report.requestedRepo || report.fullName,
      report.score,
      report.rawScore,
      report.verdict,
      nextVals.license,
      nextVals.commercialRestricted ? 1 : 0,
      nextVals.commits30d,
      nextVals.topContributorShare,
      nextVals.latestRelease,
      report.metrics.stars,
      report.metrics.forks,
      JSON.stringify(diffs),
      checkedAt,
    ],
  });
  const snap = mapSnapshotRow(ins.rows[0] as Record<string, unknown>);
  for (const d of diffs) {
    await c.execute({
      sql: "INSERT INTO repo_alerts (repo, field, severity, change_text, impact_text, created_at) VALUES (?,?,?,?,?,?)",
      args: [report.fullName, d.field, d.severity, d.change, d.impact, checkedAt],
    });
  }
  return snap;
}

export type RepoAlertRow = {
  id: number;
  repo: string;
  field: RepoDiffItem["field"];
  severity: RepoDiffItem["severity"];
  change: string;
  impact: string;
  createdAt: string;
};

export async function listRepoAlerts(opts?: { deviceId?: string; repo?: string; limit?: number }): Promise<RepoAlertRow[]> {
  const c = await db();
  const limit = Math.max(1, Math.min(100, opts?.limit ?? 30));
  if (opts?.repo) {
    const r = await c.execute({
      sql: "SELECT * FROM repo_alerts WHERE LOWER(repo) = LOWER(?) ORDER BY created_at DESC, id DESC LIMIT ?",
      args: [opts.repo, limit],
    });
    return r.rows.map((x) => ({
      id: Number(x.id),
      repo: String(x.repo),
      field: String(x.field) as RepoDiffItem["field"],
      severity: String(x.severity) as RepoDiffItem["severity"],
      change: String(x.change_text),
      impact: String(x.impact_text),
      createdAt: String(x.created_at),
    }));
  }
  if (opts?.deviceId) {
    const r = await c.execute({
      sql: `SELECT a.* FROM repo_alerts a
            JOIN repo_watchlist w ON LOWER(w.repo) = LOWER(a.repo)
            WHERE w.device_id = ?
            ORDER BY a.created_at DESC, a.id DESC
            LIMIT ?`,
      args: [opts.deviceId, limit],
    });
    return r.rows.map((x) => ({
      id: Number(x.id),
      repo: String(x.repo),
      field: String(x.field) as RepoDiffItem["field"],
      severity: String(x.severity) as RepoDiffItem["severity"],
      change: String(x.change_text),
      impact: String(x.impact_text),
      createdAt: String(x.created_at),
    }));
  }
  const r = await c.execute({
    sql: "SELECT * FROM repo_alerts ORDER BY created_at DESC, id DESC LIMIT ?",
    args: [limit],
  });
  return r.rows.map((x) => ({
    id: Number(x.id),
    repo: String(x.repo),
    field: String(x.field) as RepoDiffItem["field"],
    severity: String(x.severity) as RepoDiffItem["severity"],
    change: String(x.change_text),
    impact: String(x.impact_text),
    createdAt: String(x.created_at),
  }));
}

export async function watchRepo(deviceId: string, canonicalRepo: string): Promise<void> {
  const c = await db();
  await c.execute({
    sql: "INSERT OR IGNORE INTO repo_watchlist (device_id, repo, created_at) VALUES (?, ?, ?)",
    args: [deviceId, canonicalRepo, nowIso()],
  });
}

export async function unwatchRepo(deviceId: string, repo: string): Promise<void> {
  const c = await db();
  await c.execute({
    sql: "DELETE FROM repo_watchlist WHERE device_id = ? AND LOWER(repo) = LOWER(?)",
    args: [deviceId, repo],
  });
}

export async function listWatchedRepos(deviceId: string): Promise<WatchedRepoSummary[]> {
  const c = await db();
  const wRes = await c.execute({
    sql: "SELECT repo, created_at FROM repo_watchlist WHERE device_id = ? ORDER BY created_at DESC",
    args: [deviceId],
  });
  const out: WatchedRepoSummary[] = [];
  for (const row of wRes.rows) {
    const repo = String(row.repo);
    const snapRes = await c.execute({
      sql: "SELECT * FROM repo_snapshots WHERE LOWER(repo) = LOWER(?) ORDER BY checked_at DESC, id DESC LIMIT 12",
      args: [repo],
    });
    const history = snapRes.rows.map((r) => mapSnapshotRow(r as Record<string, unknown>));
    out.push({
      repo,
      addedAt: String(row.created_at),
      latest: history[0] ?? null,
      history,
    });
  }
  return out;
}

export async function listAllWatchedRepoNames(limit = 5): Promise<string[]> {
  const c = await db();
  const r = await c.execute({
    sql: `SELECT w.repo, MAX(s.checked_at) AS last_checked
          FROM repo_watchlist w
          LEFT JOIN repo_snapshots s ON LOWER(s.repo) = LOWER(w.repo)
          GROUP BY LOWER(w.repo)
          ORDER BY last_checked ASC NULLS FIRST
          LIMIT ?`,
    args: [limit],
  });
  return r.rows.map((row) => String(row.repo));
}

