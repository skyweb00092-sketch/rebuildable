# Rebuildable

[![CI](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml/badge.svg)](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml)

**Before you fork it, know if you can sell it — and track when that changes.**

Rebuildable is a build-vs-buy-vs-fork engineering workbench built on live GitHub repository health audits, a Repo Watch drift loop, 20 curated source-linked SaaS teardowns, a deterministic 7-axis effort estimator, a clean-room starter CLI, REST API, and a 7-tool MCP server.

## Architecture & Capabilities
- **GitHub Fork-Readiness Analyzer with Commercial License Gate (`/tools/fork-readiness`)** — analyzes live public GitHub API metadata across license permissiveness, true 30-day commit velocity (`since`), bus factor, adoption, and maintenance hygiene. Source-available (`BSL`, `SSPL`, `Sustainable Use`, `NOASSERTION`) and strong copyleft (`AGPL`, `GPL`) licenses trigger a hard commercial gate so restricted repos are never rated `"Strong fork candidate"` for commercial SaaS. Surfaces redirected/renamed repos (`calcom/cal.com → calcom/cal.diy`).
- **Repo Watch Loop & Dated Drift Diffs (`/watchlist`, `/api/cron/recrawl`)** — watch any GitHub repository to record dated snapshots and detect license changes, commercial gate shifts, commit velocity drops, bus-factor concentration spikes, and new releases. Scheduled refresh cron fails closed (`401`) unless `CRON_SECRET` is configured and supplied via `Authorization: Bearer`.
- **20 curated SSR teardowns (`/`, `/[slug]`, `/compare`)** — source-linked facts with honest separation between source-linked and verbatim quote-backed coverage, 7-bar complexity silhouettes, keyboard search (`/`), 1-click Compare dock, architectural twins, interactive failure-mode simulator, and full responsive mobile navigation.
- **Unified Production & Eval Grounding Verifier (`src/lib/grounding.ts`, `pnpm eval`, `/evals`)** — both production LLM synthesis and the CI eval harness run the exact same verifier (`verifyGrounding`), checking verbatim quote overlap, numeric/price fidelity, negation & restriction polarity, unquoted stated facts, short-quote bypasses, and dangling fact refs across 13 adversarial and boundary stress tests.
- **Hardened Fetcher, Write Locks & Spend Protection** — hop-by-hop `redirect: "manual"` SSRF protection blocking private, CGNAT (`100.64/10`), benchmarking (`198.18/15`), and IPv4-mapped IPv6 addresses before following redirects; final-origin `robots.txt` + HTML challenge rejection; atomic SQLite/libSQL rate limiting on REST & MCP (`/api/mcp`); curated slug write locks; global daily generation cap; redacted public `/status` telemetry; and paused anonymous heuristic generation when no LLM key is set.
- **Clean-Room Starter CLI & 7-Tool MCP Server (`packages/cli`, `/api/mcp`)** — `rebuildable init <slug>` scaffolds `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, `DECISIONS.md`, and `CHECKLIST.md`; `/api/mcp` exposes `search_teardowns`, `get_teardown`, `compare_teardowns`, `find_architectural_twins`, `get_agents_md`, `check_website_stack`, and `analyze_github_repo`.

## Documentation
- [Architecture & Design Decisions (ADRs)](docs/ARCHITECTURE.md)
- [Production Deployment Guide (Vercel + Turso + Docker)](docs/DEPLOYMENT.md)

## Quick start

```bash
pnpm install
cp .env.example .env.local   # optional: add GOOGLE_GENERATIVE_AI_API_KEY + GITHUB_TOKEN + CRON_SECRET
pnpm validate:seed           # validate all 20 curated teardowns
pnpm eval                    # run schema, citation coverage & 13-case unified grounding stress tests
pnpm test:core               # run deterministic scoring, diffing & AGENTS.md tests
pnpm test:fork-readiness     # run 5 pinned Fork-Readiness commercial gate fixtures
pnpm test:security           # run hop-by-hop redirect SSRF, robots.txt & verifier regression tests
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
