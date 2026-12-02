# Rebuildable

**How hard is it to rebuild any app?**

Evidence-cited software teardowns: 7-axis rebuild difficulty scores, interactive MVP & budget calculators for developers directing AI coding agents, side-by-side radar comparisons, Wappalyzer-grade stack & security-header inspection, live streaming teardown generation, community build-log calibration, REST API, and a native MCP server.

## Key upgrades over static teardown directories
- **100% SSR directory & teardown pages** (zero empty-state hydration flashes, full JSON-LD & dynamic XML sitemap)
- **Live streaming teardown generator** (`/generate`) powered by Vercel AI SDK (Gemini default; supports Claude, OpenAI, OpenRouter, plus a real public-signal heuristic mode when no key is set)
- **Grounding verifier** that checks every `observed` and `stated` fact against fetched source text and downgrades unverified claims to `inferred`
- **Deterministic scoring rubric** computed in code (`0.55 × mean + 0.45 × hardest`) so scores stay comparable
- **Interactive estimate calculator** with Brooks's Law team scaling, AI workflow multiplier, day rate, module toggles, and downloadable `AGENTS.md` / `CLAUDE.md`
- **Compare mode** (`/compare/[a]-vs-[b]`) with overlaid 7-axis SVG radar chart and dimension delta table
- **Stack checker v2** (`/tools/stack-checker`) matching ~75 signatures across headers, HTML, scripts, cookies, DNS (NS/MX/TXT), `security.txt`, plus A+–F security header grading
- **Watchlist & version diffs** (`/watchlist`, `/changes`) tracking how products change across re-crawls
- **Community build logs** (`/build-logs`) computing a median actual-vs-estimate calibration ratio
- **REST API v1 & MCP server** (`/api/v1/*`, `/api/mcp`) so Claude Code, Cursor, and Antigravity can query teardowns directly
- **A-grade security headers** configured out of the box in `next.config.ts`

## Quick start

```bash
pnpm install
cp .env.example .env.local   # optional: add GOOGLE_GENERATIVE_AI_API_KEY for live LLM synthesis
pnpm validate:seed           # verify all curated seed teardowns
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
