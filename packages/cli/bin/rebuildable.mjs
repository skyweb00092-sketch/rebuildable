#!/usr/bin/env node
/**
 * Rebuildable CLI (zero external dependencies, Node >= 20).
 * Usage:
 *   rebuildable list [--api URL]
 *   rebuildable search <query>
 *   rebuildable show <slug>
 *   rebuildable compare <slugA> <slugB>
 *   rebuildable init <slug> [dir] [--tier core|mvp|parity] [--team 1]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_SEED_DIR = path.resolve(__dirname, "../../../data/seed");
const DIMS = ["data", "integrations", "realtime", "compliance", "domain", "frontend", "infra"];
const DIM_LABELS = ["Data", "Integrations", "Real-time", "Compliance", "Domain", "Frontend", "Infra"];
const DLABELS = ["", "Trivial", "Easy", "Moderate", "Hard", "Very hard"];
const BARS = [" ", "▁", "▂", "▄", "▆", "█"];

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[k] = next;
        i++;
      } else {
        flags[k] = true;
      }
    } else {
      pos.push(a);
    }
  }
  return { cmd: pos[0] || "help", args: pos.slice(1), flags };
}

function overallScore(t) {
  const s = DIMS.map((k) => t.dimensions[k].score);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return Math.min(5, Math.max(1, Math.round(0.55 * mean + 0.45 * Math.max(...s))));
}

function tierDays(t, tier) {
  const order = { core: 0, mvp: 1, parity: 2 };
  const max = order[tier] ?? 1;
  const comps = t.components.filter((c) => order[c.tier] <= max);
  return [
    comps.reduce((a, c) => a + c.days[0], t.foundationDays[0]),
    comps.reduce((a, c) => a + c.days[1], t.foundationDays[1]),
  ];
}

function asciiFingerprint(t) {
  return DIMS.map((k) => BARS[t.dimensions[k].score] || "▁").join("");
}

function loadLocalSeeds() {
  if (!fs.existsSync(LOCAL_SEED_DIR)) return [];
  return fs
    .readdirSync(LOCAL_SEED_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(LOCAL_SEED_DIR, f), "utf8")));
}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

async function loadAll(apiBase) {
  if (apiBase) {
    try {
      const data = await fetchJson(`${apiBase.replace(/\/$/, "")}/api/v1/teardowns`);
      if (Array.isArray(data.teardowns)) return { source: "api", items: data.teardowns };
    } catch {
      // fall through to local seeds
    }
  }
  const seeds = loadLocalSeeds();
  return {
    source: "local",
    items: seeds.map((t) => ({
      slug: t.slug,
      name: t.name,
      domain: t.domain,
      category: t.category,
      score: overallScore(t),
      label: DLABELS[overallScore(t)],
      mvpDays: tierDays(t, "mvp"),
      verdict: t.verdict.headline,
      fingerprint: asciiFingerprint(t),
    })),
  };
}

async function loadOne(slug, apiBase) {
  const clean = slug.toLowerCase();
  if (apiBase) {
    try {
      const data = await fetchJson(`${apiBase.replace(/\/$/, "")}/api/v1/teardowns/${clean}`);
      if (data.teardown) return data.teardown;
    } catch {
      // fall back to local seed
    }
  }
  const localPath = path.join(LOCAL_SEED_DIR, `${clean}.json`);
  if (fs.existsSync(localPath)) return JSON.parse(fs.readFileSync(localPath, "utf8"));
  throw new Error(`Teardown "${slug}" not found. Run \`rebuildable list\` to see available slugs.`);
}

function buildFiles(t, tier, team) {
  const order = { core: 0, mvp: 1, parity: 2 };
  const selected = t.components.filter((c) => order[c.tier] <= (order[tier] ?? 1));
  const [lo, hi] = tierDays(t, tier);
  const score = overallScore(t);

  const agentsMd = `# AGENTS.md — Original ${t.name}-class ${tier.toUpperCase()}

> Scaffolded by Rebuildable CLI from public signals (${t.researchedAt}).
> Rule #1: Build an original clean-room implementation. Never copy code, branding, assets, or text from ${t.name}.

## Goal
Build an original product inspired by the problem **${t.name}** solves: ${t.tagline}

- **Difficulty:** ${score}/5 (${DLABELS[score]}) · 7-axis profile \`${asciiFingerprint(t)}\`
- **Verdict:** ${t.verdict.headline}
- **Estimated effort (${tier.toUpperCase()}):** ${lo}–${hi} working days (${team} dev${team > 1 ? "s" : ""} directing AI coding agents)
- **Biggest uncertainty:** ${t.biggestUncertainty}

## Hard engineering problems (design first)
${t.hardProblems.map((h, i) => `${i + 1}. **${h.title}** [${h.difficulty} / ${h.type}] — ${h.detail}`).join("\n")}

## Build milestones
### Foundation (${t.foundationDays[0]}–${t.foundationDays[1]}d)
- [ ] Auth, workspaces, roles, CI, error tracking, A+ security headers

### Product modules
${selected.map((c) => `- [ ] **${c.name}** (${c.tier} · ${c.days[0]}–${c.days[1]}d · ${c.risk} risk) — ${c.description}`).join("\n")}
`;

  const archMd = `# Architecture Blueprint — ${t.name}-class ${tier.toUpperCase()}

## Suggested stack
| Layer | Choice | Evidence | Rationale |
|---|---|---|---|
${t.stack.map((s) => `| ${s.layer} | ${s.choice} | ${s.label} | ${s.reason} |`).join("\n")}

## 7-dimension complexity profile
| Dimension | Score | Reason |
|---|---|---|
${DIMS.map((k, i) => `| ${DIM_LABELS[i]} | ${t.dimensions[k].score}/5 | ${t.dimensions[k].reason} |`).join("\n")}

${
  t.alternatives.length
    ? `## Open-source prior art to evaluate before writing from scratch
${t.alternatives.map((a) => `- **${a.name}** (${a.license}) — ${a.url}\n  - Covers: ${a.covers}\n  - Missing: ${a.missing}`).join("\n")}`
    : ""
}
`;

  const adrMd = `# ADR-001: Build vs. Fork Decision (${t.name}-class ${tier.toUpperCase()})

- **Status:** Proposed
- **Date:** ${new Date().toISOString().slice(0, 10)}
- **Recommended approach:** ${t.verdict.approach} — ${t.verdict.headline}

## Context
${t.verdict.rationale}

## Best for
${t.verdict.bestFor}

## Non-goals
${t.verdict.notFor}

## Primary risks
${t.hardProblems.map((h) => `- **${h.title}** (${h.difficulty}): ${h.detail}`).join("\n")}
`;

  const checklistMd = `# Launch Checklist (${t.name}-class ${tier.toUpperCase()})

- [ ] Verify clean-room originality (zero copied assets, branding, or proprietary code)
- [ ] Review licenses of any forked open-source dependencies
- [ ] Configure strict HTTP security headers (HSTS, CSP, X-Frame-Options, nosniff)
- [ ] Write automated tests for top bottleneck: ${t.hardProblems[0]?.title || "core workflow"}
${selected.map((c) => `- [ ] Ship: ${c.name} (${c.days[0]}–${c.days[1]}d)`).join("\n")}
`;

  return { "AGENTS.md": agentsMd, "CLAUDE.md": agentsMd, "ARCHITECTURE.md": archMd, "DECISIONS.md": adrMd, "CHECKLIST.md": checklistMd };
}

async function main() {
  const { cmd, args, flags } = parseArgs(process.argv.slice(2));
  const apiBase = typeof flags.api === "string" ? flags.api : process.env.REBUILDABLE_API || "";

  if (cmd === "help" || flags.help || flags.h) {
    console.log(`rebuildable — clean-room architecture intelligence CLI

Commands:
  rebuildable list                          List indexed teardowns
  rebuildable search <query>                Filter teardowns by keyword
  rebuildable show <slug>                   Print full teardown summary
  rebuildable compare <slugA> <slugB>       Compare two products across 7 axes
  rebuildable init <slug> [dir]             Scaffold AGENTS.md, CLAUDE.md, ARCHITECTURE.md, DECISIONS.md & CHECKLIST.md

Options:
  --api <url>                               Rebuildable API base URL (falls back to bundled catalog)
  --tier <core|mvp|parity>                  Target scope for init (default: mvp)
  --team <n>                                Team size for init (default: 1)`);
    return;
  }

  if (cmd === "list" || cmd === "search") {
    const q = (args[0] || "").toLowerCase();
    const { items, source } = await loadAll(apiBase);
    const filtered = q
      ? items.filter((i) => `${i.name} ${i.slug} ${i.category} ${i.verdict}`.toLowerCase().includes(q))
      : items;
    console.log(`Rebuildable catalog (${filtered.length} matches · source: ${source})\n`);
    for (const i of filtered) {
      const mvp = Array.isArray(i.mvpDays) ? `${i.mvpDays[0]}–${i.mvpDays[1]}d` : "";
      console.log(
        `${i.slug.padEnd(14)} ${(i.score + "/5").padEnd(5)} ${mvp.padEnd(10)} ${(i.fingerprint || "").padEnd(9)} ${i.verdict}`,
      );
    }
    return;
  }

  if (cmd === "show") {
    const slug = args[0];
    if (!slug) throw new Error("Usage: rebuildable show <slug>");
    const t = await loadOne(slug, apiBase);
    const s = overallScore(t);
    const [cLo, cHi] = tierDays(t, "core");
    const [mLo, mHi] = tierDays(t, "mvp");
    console.log(`${t.name} (${t.domain}) — ${s}/5 ${DLABELS[s]}  [${asciiFingerprint(t)}]`);
    console.log(`Verdict: ${t.verdict.headline} (${t.verdict.approach})`);
    console.log(`Timelines (1 dev + AI): Core ${cLo}–${cHi}d · Full MVP ${mLo}–${mHi}d\n`);
    console.log("7 dimensions:");
    DIMS.forEach((k, i) => console.log(`  ${DIM_LABELS[i].padEnd(14)} ${t.dimensions[k].score}/5  ${t.dimensions[k].reason}`));
    console.log("\nHardest problems:");
    t.hardProblems.forEach((h, i) => console.log(`  ${i + 1}. ${h.title} [${h.difficulty}]`));
    if (t.alternatives.length) {
      console.log("\nOpen-source alternatives:");
      t.alternatives.forEach((a) => console.log(`  - ${a.name} (${a.license}) ${a.url}`));
    }
    return;
  }

  if (cmd === "compare") {
    const [aSlug, bSlug] = args;
    if (!aSlug || !bSlug) throw new Error("Usage: rebuildable compare <slugA> <slugB>");
    const [a, b] = await Promise.all([loadOne(aSlug, apiBase), loadOne(bSlug, apiBase)]);
    console.log(`${a.name} (${overallScore(a)}/5) vs ${b.name} (${overallScore(b)}/5)\n`);
    console.log(`${"Dimension".padEnd(16)} ${a.name.padEnd(14)} ${b.name.padEnd(14)} Delta`);
    console.log("-".repeat(58));
    DIMS.forEach((k, i) => {
      const da = a.dimensions[k].score, db = b.dimensions[k].score, d = da - db;
      const delta = d === 0 ? "Tie" : d > 0 ? `${a.name} +${d}` : `${b.name} +${Math.abs(d)}`;
      console.log(`${DIM_LABELS[i].padEnd(16)} ${(da + "/5").padEnd(14)} ${(db + "/5").padEnd(14)} ${delta}`);
    });
    return;
  }

  if (cmd === "init") {
    const slug = args[0];
    if (!slug) throw new Error("Usage: rebuildable init <slug> [target-dir]");
    const tier = ["core", "mvp", "parity"].includes(String(flags.tier)) ? String(flags.tier) : "mvp";
    const team = Math.max(1, Math.min(20, Number(flags.team || 1) || 1));
    const t = await loadOne(slug, apiBase);
    const outDir = path.resolve(process.cwd(), args[1] || `${t.slug}-starter`);
    fs.mkdirSync(outDir, { recursive: true });
    const files = buildFiles(t, tier, team);
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(outDir, name), content, "utf8");
    }
    console.log(`Scaffolded clean-room starter in ${outDir}:`);
    for (const name of Object.keys(files)) console.log(`  ✓ ${name}`);
    return;
  }

  throw new Error(`Unknown command "${cmd}". Run \`rebuildable help\`.`);
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
