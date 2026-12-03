import "server-only";
import { cache } from "react";
import { db, nowIso } from "./db";
import { TeardownSchema, type Teardown, type TeardownSummary } from "./schema";
import { summarize, overallScore, difficultyIndex, tierDays } from "./scoring";
import { diffTeardowns, type Change } from "./diff";
import { toIndexRow, type IndexRow } from "./index-row";

/* ---------------- Teardowns ---------------- */

export const listSummaries = cache(async (): Promise<TeardownSummary[]> => {
  const c = await db();
  const r = await c.execute("SELECT data, views FROM teardowns ORDER BY views DESC");
  return r.rows.map((row) => summarize(JSON.parse(String(row.data)) as Teardown, Number(row.views)));
});

export const listIndexRows = cache(async (): Promise<IndexRow[]> => {
  const c = await db();
  const r = await c.execute("SELECT data, views FROM teardowns ORDER BY views DESC");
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

/** Insert or update a teardown, recording a version with a computed diff. */
export async function upsertTeardown(input: Teardown, reason: string): Promise<{ teardown: Teardown; changes: Change[] }> {
  const c = await db();
  const existing = await getTeardownUncached(input.slug);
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

/* ---------------- Rate limiting ---------------- */

export async function rateLimit(key: string, max: number, windowSec: number): Promise<boolean> {
  const c = await db();
  const now = Math.floor(Date.now() / 1000);
  const r = await c.execute({ sql: "SELECT count, window_start FROM rate_limits WHERE key = ?", args: [key] });
  if (!r.rows.length || now - Number(r.rows[0].window_start) > windowSec) {
    await c.execute({ sql: "INSERT OR REPLACE INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)", args: [key, now] });
    return true;
  }
  if (Number(r.rows[0].count) >= max) return false;
  await c.execute({ sql: "UPDATE rate_limits SET count = count + 1 WHERE key = ?", args: [key] });
  return true;
}
