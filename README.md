# Rebuildable

[![CI](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml/badge.svg)](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml)

**Build vs. Buy vs. Fork — Engineering Intelligence Workbench.**

Rebuildable turns public web and GitHub signals into evidence-grounded software teardowns: 7-axis deterministic complexity profiles, interactive Brooks's Law MVP & budget estimators, an interactive failure-mode simulator, architectural-twin similarity search, GitHub Fork-Readiness scoring, automated citation-grounding evals, live pipeline observability, a clean-room starter CLI, REST API, and a 7-tool MCP server.

## Architecture & Capabilities
- **20 curated, 100%-grounded SSR teardowns** — zero empty-state hydration flash, 7-bar complexity silhouettes, keyboard search (`/`), 1-click floating Compare dock, full JSON-LD, and dynamic XML sitemap.
- **Live SSE teardown generator with durable retries & telemetry (`/generate`, `/status`)** — polite `robots.txt` + SSRF-guarded crawler + Vercel AI SDK structured output (Gemini default; supports Claude, OpenAI, OpenRouter, plus live public-signal heuristic mode), exponential backoff retries, per-stage p50/p95 latency & token-cost telemetry, and weekly scheduled re-crawls (`/api/cron/recrawl`).
- **Automated Eval Harness & Public Scorecard (`pnpm eval`, `/evals`)** — validates Zod schema integrity, 100% citation faithfulness across 153 facts, zero deterministic score drift, and 8/8 adversarial hallucination-catch stress tests (100% precision & recall).
- **GitHub Fork-Readiness Analyzer (`/tools/fork-readiness`)** — paste any public GitHub repo (or click directly from any OSS alternative) to score fork viability `0–100` across license permissiveness, commit velocity, bus factor, community adoption, and maintenance hygiene.
- **Architectural Twins & Failure-Mode Simulator (`/[slug]`)** — weighted cosine + Jaccard + TF-IDF similarity surfaces closest structural twins across the catalog; toggle `10× Traffic`, `3rd-party 429`, or `Offline / Partition` inside the architecture inspector to highlight bottleneck layers.
- **Interactive Estimator & Clean-Room CLI (`/tools/estimate`, `packages/cli`)** — Brooks's Law team scaling (`team^0.74`), AI workflow multiplier, day rate, community calibration, and `rebuildable init <slug>` scaffolding `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, `DECISIONS.md`, and `CHECKLIST.md`.
- **REST API v1 & 7-Tool MCP Server (`/api/v1/*`, `/api/mcp`)** — native JSON-RPC 2.0 MCP tools (`search_teardowns`, `get_teardown`, `compare_teardowns`, `find_architectural_twins`, `get_agents_md`, `check_website_stack`, `analyze_github_repo`).

## Documentation
- [Architecture & Design Decisions (ADRs)](docs/ARCHITECTURE.md)
- [Production Deployment Guide (Vercel + Turso + Docker)](docs/DEPLOYMENT.md)

## Quick start

```bash
pnpm install
cp .env.example .env.local   # optional: add GOOGLE_GENERATIVE_AI_API_KEY for live LLM synthesis
pnpm validate:seed           # validate all 20 curated teardowns (153 grounded facts)
pnpm eval                    # run schema, grounding & adversarial hallucination evals
pnpm test:core               # run deterministic scoring, diffing & AGENTS.md tests
pnpm test:cli                # verify clean-room starter CLI scaffolding
pnpm build && pnpm test:e2e  # run Desktop + Mobile Playwright E2E & security-header suite
pnpm dev                     # http://localhost:3000
```

## CLI usage

```bash
node packages/cli/bin/rebuildable.mjs list
node packages/cli/bin/rebuildable.mjs compare notion linear
node packages/cli/bin/rebuildable.mjs init notion ./my-workspace --tier core --team 2
```

## MCP configuration (Claude Code / Cursor / Antigravity)

```json
{
  "mcpServers": {
    "rebuildable": {
      "url": "http://localhost:3000/api/mcp"
    }
  }
}
```
