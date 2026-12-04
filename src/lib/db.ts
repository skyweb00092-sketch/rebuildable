import "server-only";
import { createClient, type Client } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

/**
 * SQLite via libSQL. Locally a file under ./data/db, in production point
 * DATABASE_URL at Turso (libsql://...) with DATABASE_AUTH_TOKEN.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS teardowns (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  score INTEGER NOT NULL,
  difficulty_index INTEGER NOT NULL,
  data TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS teardown_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  changes TEXT NOT NULL DEFAULT '[]',
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_slug ON teardown_versions(slug, version);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  input TEXT NOT NULL,
  slug TEXT,
  status TEXT NOT NULL,
  mode TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS job_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL,
  ts TEXT NOT NULL,
  stage TEXT NOT NULL,
  message TEXT NOT NULL,
  data TEXT
);
CREATE INDEX IF NOT EXISTS idx_job_events ON job_events(job_id, id);
CREATE TABLE IF NOT EXISTS stage_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  ok INTEGER NOT NULL DEFAULT 1,
  provider TEXT,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stage_metrics_stage ON stage_metrics(stage, created_at);
CREATE TABLE IF NOT EXISTS cron_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS watchlist (
  device_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  email TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (device_id, slug)
);
CREATE TABLE IF NOT EXISTS build_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  author TEXT NOT NULL,
  tier TEXT NOT NULL,
  team_size INTEGER NOT NULL,
  days_actual REAL NOT NULL,
  estimate_mid REAL NOT NULL,
  stack TEXT,
  notes TEXT,
  link TEXT,
  approved INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_build_logs_slug ON build_logs(slug);
CREATE TABLE IF NOT EXISTS stack_checks (
  host TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS repo_watchlist (
  device_id TEXT NOT NULL,
  repo TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (device_id, repo)
);
CREATE TABLE IF NOT EXISTS repo_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repo TEXT NOT NULL,
  requested_repo TEXT,
  score INTEGER NOT NULL,
  raw_score INTEGER NOT NULL,
  verdict TEXT NOT NULL,
  license TEXT NOT NULL,
  commercial_restricted INTEGER NOT NULL DEFAULT 0,
  commits_30d INTEGER NOT NULL DEFAULT 0,
  top_contributor_share REAL NOT NULL DEFAULT 0,
  latest_release TEXT,
  stars INTEGER NOT NULL DEFAULT 0,
  forks INTEGER NOT NULL DEFAULT 0,
  diffs TEXT NOT NULL DEFAULT '[]',
  checked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_repo_snapshots_repo ON repo_snapshots(repo, checked_at DESC);
CREATE TABLE IF NOT EXISTS repo_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repo TEXT NOT NULL,
  field TEXT NOT NULL,
  severity TEXT NOT NULL,
  change_text TEXT NOT NULL,
  impact_text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_repo_alerts_repo ON repo_alerts(repo, created_at DESC);
`;

const globalForDb = globalThis as unknown as { __db?: Client; __dbReady?: Promise<void> };

function makeClient(): Client {
  const url = process.env.DATABASE_URL || `file:${path.join(process.cwd(), "data", "db", "rebuildable.db")}`;
  if (url.startsWith("file:")) {
    fs.mkdirSync(path.dirname(url.slice(5)), { recursive: true });
  }
  return createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
}

export function rawDb(): Client {
  if (!globalForDb.__db) globalForDb.__db = makeClient();
  return globalForDb.__db;
}

/** Returns a ready client: schema migrated (including idempotent column upgrades) and seed synced. */
export async function db(): Promise<Client> {
  const c = rawDb();
  if (!globalForDb.__dbReady) {
    globalForDb.__dbReady = (async () => {
      await c.executeMultiple(SCHEMA);
      // Idempotent additive migrations for existing local SQLite files
      await c.execute("ALTER TABLE jobs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1").catch(() => {});
      await c.execute("ALTER TABLE jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3").catch(() => {});
      const { seedMissing } = await import("./seed");
      await seedMissing(c);
    })().catch((e) => {
      globalForDb.__dbReady = undefined;
      throw e;
    });
  }
  await globalForDb.__dbReady;
  return c;
}

export const nowIso = () => new Date().toISOString();
