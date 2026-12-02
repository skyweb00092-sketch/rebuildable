import "server-only";
import type { Client } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import { TeardownSchema } from "./schema";
import { overallScore, difficultyIndex } from "./scoring";

export const SEED_DIR = path.join(process.cwd(), "data", "seed");

/** Loads curated seed teardowns from data/seed/*.json when the DB is empty. */
export async function seedIfEmpty(c: Client) {
  const r = await c.execute("SELECT COUNT(*) AS n FROM teardowns");
  if (Number(r.rows[0].n) > 0) return;
  if (!fs.existsSync(SEED_DIR)) return;
  const files = fs.readdirSync(SEED_DIR).filter((f) => f.endsWith(".json"));
  const now = new Date().toISOString();
  for (const f of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(SEED_DIR, f), "utf8"));
    const parsed = TeardownSchema.safeParse(raw);
    if (!parsed.success) {
      console.warn(`[seed] skipping ${f}: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      continue;
    }
    const t = parsed.data;
    const views = seededViews(t.slug);
    await c.execute({
      sql: `INSERT OR IGNORE INTO teardowns (slug,name,category,score,difficulty_index,data,version,views,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [t.slug, t.name, t.category, overallScore(t), difficultyIndex(t), JSON.stringify(t), t.version, views, now, now],
    });
    await c.execute({
      sql: `INSERT INTO teardown_versions (slug,version,data,changes,reason,created_at) VALUES (?,?,?,?,?,?)`,
      args: [t.slug, t.version, JSON.stringify(t), "[]", "Initial curated teardown", t.researchedAt],
    });
  }
}

/** Deterministic pseudo-popularity so "Most popular" sorting is stable on a fresh install. */
function seededViews(slug: string) {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 200 + (h % 4800);
}
