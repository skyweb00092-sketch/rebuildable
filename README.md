# Rebuildable

[![CI](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml/badge.svg)](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml)

**How hard is it to rebuild any app?**

Rebuildable is an evidence-grounded software intelligence workbench: 7-axis deterministic complexity profiles, interactive Brooks's Law MVP & budget estimators, side-by-side radar comparisons, Wappalyzer-grade stack & security-header inspection, live SSE teardown generation with automated citation verification, community build-log calibration, REST API, and a native MCP server.

## Highlights
- **100% SSR specification index & teardown handbooks** — zero empty-state hydration flash, 7-bar complexity silhouettes, keyboard search (`/`), 1-click floating Compare dock, full JSON-LD, and dynamic XML sitemap.
- **Live streaming teardown generator (`/generate`)** — polite `robots.txt` + SSRF-guarded crawler + Vercel AI SDK structured output (Gemini default; supports Claude, OpenAI, OpenRouter, plus a live public-signal heuristic fallback) + automated quote-overlap citation verifier.
- **Deterministic rubric (`src/lib/scoring.ts`)** — overall difficulty (`round(0.55 × mean + 0.45 × max)`), tier timelines, and portability scores are computed in code, never freely invented by an LLM.
- **Interactive estimator & `AGENTS.md` export (`/tools/estimate`)** — module toggles, Brooks's Law team scaling (`team^0.74`), AI workflow multiplier, blended day rate, community calibration, and downloadable `AGENTS.md` / `CLAUDE.md`.
- **Stack checker v2 & security grader (`/tools/stack-checker`)** — ~75 signatures across HTTP headers, HTML, scripts, meta, cookies, DNS (`NS`/`MX`/`TXT`), and `security.txt`, plus A+–F security header grading.
- **REST API v1 & MCP server (`/api/v1/*`, `/api/mcp`)** — query teardowns, compare products, inspect stacks, and pull starter specs directly inside Claude Code, Cursor, or Antigravity.

## Documentation
- [Architecture & Design Decisions (ADRs)](docs/ARCHITECTURE.md)
- [Production Deployment Guide (Vercel + Turso + Docker)](docs/DEPLOYMENT.md)

## Quick start

```bash
pnpm install
cp .env.example .env.local   # optional: add GOOGLE_GENERATIVE_AI_API_KEY for live LLM synthesis
pnpm validate:seed           # validate all 15 curated seed teardowns
pnpm test:core               # run deterministic scoring, diffing & AGENTS.md assertions
pnpm build && pnpm test:e2e  # run Desktop + Mobile Playwright E2E & security-header tests
pnpm dev                     # http://localhost:3000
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
