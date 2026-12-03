# Architecture & Design Decisions

Rebuildable is an evidence-grounded software intelligence workbench built with Next.js 15 (App Router), TypeScript, libSQL (SQLite locally / Turso in production), and the Vercel AI SDK.

## System overview

```mermaid
flowchart LR
  User["Browser / Agent / MCP"] --> Next["Next.js 15 App Router"]
  Next --> SSR["SSR Pages + JSON-LD + SVG Badges"]
  Next --> API["REST API v1 & MCP JSON-RPC 2.0"]
  Next --> Stream["SSE Stream (/api/jobs/:id/stream)"]
  API --> Fetcher["Polite Fetcher (robots.txt + SSRF guard + DNS)"]
  Fetcher --> Detector["Stack Detector (~75 signatures + Sec Grade)"]
  Fetcher --> Engine["LLM Synthesis (Vercel AI SDK + Zod)"]
  Engine --> Grounder["Citation Verifier (quote-overlap check)"]
  Grounder --> Scorer["Deterministic Rubric (0.55*mean + 0.45*max)"]
  Scorer --> Diff["Version Differ"]
  Diff --> DB[("libSQL / Turso")]
```

## Key Architecture Decision Records (ADRs)

### ADR-01: Deterministic scoring in code, never by the LLM
- **Context:** Asking an LLM directly for an overall `1–5` score or MVP timeline produces inconsistent numbers across models and runs.
- **Decision:** The LLM (or curator) only produces structured inputs: 7 individual dimension scores (`1–5`) with rationales and a list of concrete build components with `[low, high]` working-day ranges. Headline difficulty (`round(0.55 × mean + 0.45 × max)`), tier timelines (`core` / `mvp` / `parity`), and portability scores (`0–10`) are computed deterministically in [`src/lib/scoring.ts`](../src/lib/scoring.ts).
- **Consequence:** Every product in the directory is directly comparable under one auditable formula, and the interactive estimator can dynamically recompute timelines and Brooks's Law team overhead (`team^0.74`) client-side with zero drift.

### ADR-02: Automated citation grounding verifier
- **Context:** LLM-generated teardowns frequently hallucinate APIs, stacks, or pricing tiers.
- **Decision:** Every fact carries an explicit evidence label: `observed` (measured from HTTP headers, HTML markers, scripts, or DNS), `stated` (published on a fetched public page), or `inferred` (engineering estimate). Before saving any generated teardown, [`verifyGrounding`](../src/lib/engine.ts) checks that every `observed`/`stated` fact references a real fetched source ID and shares token overlap (`>= 45%`) with that source's text; unverified claims are automatically downgraded to `inferred`.
- **Consequence:** Users and downstream AI agents can tell at a glance which claims are backed by public evidence versus engineering judgment.

### ADR-03: Polite crawling & SSRF defense
- **Context:** Accepting arbitrary user URLs for live analysis (`/generate` and `/tools/stack-checker`) introduces SSRF and abusive-crawling risks.
- **Decision:** [`src/lib/fetcher.ts`](../src/lib/fetcher.ts) resolves DNS before every request and rejects loopback, link-local, RFC1918, and IPv6 private ranges (re-checking after HTTP redirects), enforces strict byte & timeout caps, checks `robots.txt` before fetching, deduplicates canonical subpage URLs, and applies per-IP rate limits in SQLite.

### ADR-04: Dual-mode libSQL persistence (zero-friction local + Turso edge production)
- **Context:** Requiring Docker/Postgres just to run a local dev server slows contributors and CI pipelines.
- **Decision:** [`src/lib/db.ts`](../src/lib/db.ts) uses `@libsql/client` with automatic schema bootstrap and curated seed loading from `data/seed/*.json`. Locally it writes to `./data/db/rebuildable.db`; in production, setting `DATABASE_URL=libsql://...` and `DATABASE_AUTH_TOKEN=...` switches seamlessly to Turso with zero code changes.

### ADR-05: Native HTTP JSON-RPC 2.0 MCP server alongside REST
- **Context:** Builders increasingly evaluate architectures directly from Claude Code, Cursor, or Antigravity rather than switching browser tabs.
- **Decision:** [`src/app/api/mcp/route.ts`](../src/app/api/mcp/route.ts) implements the Model Context Protocol (`initialize`, `tools/list`, `tools/call`) directly as a stateless Next.js route handler, exposing 7 tools: `search_teardowns`, `get_teardown`, `compare_teardowns`, `find_architectural_twins`, `get_agents_md`, `check_website_stack`, and `analyze_github_repo`.

### ADR-06: Automated eval harness with adversarial hallucination tests
- **Context:** Prompt changes and model upgrades silently regress grounding quality unless gated by deterministic evals.
- **Decision:** [`src/lib/evals.ts`](../src/lib/evals.ts) and [`scripts/run-eval.ts`](../scripts/run-eval.ts) run as a CI gate (`pnpm eval`), validating 100% schema conformance, 100% citation grounding across the 20-product catalog, 3× zero-drift deterministic scoring, and 8 adversarial stress tests (fabricated quotes, missing source IDs, negation polarity flips, dangling refs), publishing results publicly at `/evals`.

### ADR-07: Dual-signal Build-vs-Fork analysis (Architectural Twins + GitHub Fork-Readiness)
- **Context:** Knowing a product is 4/5 hard is only half the decision — builders also need to know whether an open-source alternative is actually healthy enough to fork and which solved architectures share the same bottlenecks.
- **Decision:** [`src/lib/similarity.ts`](../src/lib/similarity.ts) computes weighted cosine + Jaccard + TF-IDF overlap across dimensions, stack layers, and bottlenecks to surface Architectural Twins, while [`src/lib/repo-analyzer.ts`](../src/lib/repo-analyzer.ts) evaluates live GitHub repository telemetry across 5 deterministic axes (license, commit velocity, bus factor, adoption, maintenance hygiene).

