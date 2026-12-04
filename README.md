# Rebuildable

[![CI](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml/badge.svg)](https://github.com/skyweb00092-sketch/rebuildable/actions/workflows/ci.yml)

**Before you fork it, know if you can sell it — and track when that changes.**

Rebuildable is a build-vs-buy-vs-fork engineering workbench built on live GitHub repository health audits, a Repo Watch drift loop with subscribable RSS alerts, 20 curated SaaS build-vs-buy blueprints, a deterministic 7-axis effort estimator, a clean-room starter CLI, REST API, and a 7-tool MCP server.

## Architecture & Capabilities
- **GitHub Fork-Readiness Analyzer with Commercial & Archived Gates (`/`, `/tools/fork-readiness`)** — analyzes live public GitHub API metadata across license permissiveness, true 30-day commit velocity (`since`), bus factor, adoption, and maintenance hygiene. Source-available (`BSL`, `SSPL`, `Sustainable Use`, `NOASSERTION`) and strong copyleft (`AGPL`, `GPL`) licenses cap verdicts so restricted repos are never rated `"Strong fork candidate"` for commercial SaaS; archived read-only upstreams cap at `≤ 44/100` (`"High fork risk (archived upstream)"`); renamed repos (`calcom/cal.com → calcom/cal.diy`) are surfaced explicitly; shared 6-hour SQLite caching + atomic global unauthenticated budget (`25/hr`) protects GitHub quota.
- **Repo Watch Loop & Subscribable Drift Digest (`/watchlist`, `/api/watchlist/feed.xml`, `/api/cron/recrawl`)** — watch any GitHub repository to record dated snapshots and emit drift alerts on license changes, commercial-gate flips, commit velocity drops, bus-factor concentration spikes, and new releases. Subscribe in Slack (`/feed subscribe`) or any RSS reader via `/api/watchlist/feed.xml`. Scheduled refresh cron fails closed (`401`) unless `CRON_SECRET` is configured and supplied via `Authorization: Bearer`.
- **20 curated SSR blueprints (`/`, `/[slug]`, `/compare`)** — 100% of non-inferred (`observed` + `stated`) seed facts carry verbatim quotes (`39/39`), with all unquoted architectural summaries transparently labeled `inferred` (`114`, `0` unquoted non-inferred facts). Includes 7-bar complexity silhouettes, keyboard search (`/`), 1-click Compare dock, architectural twins, interactive failure-mode simulator, and full responsive desktop + mobile navigation.
- **Unified Production & Eval Claim-to-Quote Verifier (`src/lib/grounding.ts`, `pnpm eval`, `/evals`)** — both production LLM synthesis and the CI eval harness run the exact same verifier (`verifyGrounding`), enforcing single-span quote continuity, claim-to-quote entity/tier/billing-period entailment, numeric/price fidelity, negation & restriction polarity, unquoted stated-fact rejection, short-quote rejection, and dangling-ref cleanup across **18/18** adversarial and boundary stress tests.
- **Hardened Fetcher, IP Pinning, Write Locks & Spend Protection** — hop-by-hop `redirect: "manual"` SSRF defense with **resolved-IP socket pinning** (zero second DNS lookup — closes DNS rebinding), blocking private, CGNAT (`100.64/10`), benchmarking (`198.18/15`), and IPv4-mapped IPv6 addresses; final-origin `robots.txt` + HTML challenge rejection; platform-trusted client IP extraction (`src/lib/client-ip.ts`) + atomic SQLite/libSQL client+global rate limiting across REST, Watchlist & MCP; curated slug write locks; Next.js 15 `after()` serverless job scheduling; global daily generation cap; redacted public `/status` telemetry; and paused anonymous heuristic generation when no LLM key is set.
- **Clean-Room Starter CLI & 7-Tool MCP Server (`packages/cli`, `/api/mcp`)** — `rebuildable init <slug>` scaffolds `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, `DECISIONS.md`, and `CHECKLIST.md`; `/api/mcp` exposes `search_teardowns`, `get_teardown`, `compare_teardowns`, `find_architectural_twins`, `get_agents_md`, `check_website_stack`, and `analyze_github_repo`.

## Documentation
- [Architecture & Design Decisions (ADRs)](docs/ARCHITECTURE.md)
- [Production Deployment Guide (Vercel + Turso + Docker)](docs/DEPLOYMENT.md)

## Quick start

```bash
pnpm install
cp .env.example .env.local   # optional: add GOOGLE_GENERATIVE_AI_API_KEY + GITHUB_TOKEN + CRON_SECRET
pnpm validate:seed           # validate all 20 curated blueprints
pnpm eval                    # run schema, citation coverage & 18-case unified claim+quote stress tests
pnpm test:core               # run deterministic scoring, diffing & AGENTS.md tests
pnpm test:fork-readiness     # run 6 pinned Fork-Readiness commercial & archived gate fixtures
pnpm test:security           # run DNS-rebinding IP pinning, redirect SSRF, robots.txt & verifier tests
pnpm test:cli                # verify clean-room starter CLI scaffolding
pnpm build && pnpm test:e2e  # run Desktop + Mobile Playwright E2E, MCP & security-header suite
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
