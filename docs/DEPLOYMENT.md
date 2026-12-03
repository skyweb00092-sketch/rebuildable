# Production Deployment Guide (5 Minutes)

Rebuildable deploys cleanly to **Vercel + Turso** (free tiers cover thousands of daily visits) or any Docker host (Fly.io, Railway, Render).

## Option A: Vercel + Turso + Gemini (Recommended)

### 1. Create a Turso database (free tier)
```bash
# Install Turso CLI: https://docs.turso.tech/cli/installation
turso auth login
turso db create rebuildable
turso db show rebuildable --url          # -> DATABASE_URL (libsql://...)
turso db tokens create rebuildable       # -> DATABASE_AUTH_TOKEN
```
Schema migration and initial seeding of the 15 curated teardowns run automatically on the first request.

### 2. Get a Gemini API key (optional, enables live LLM teardowns)
Create a key at [Google AI Studio](https://aistudio.google.com/apikey) (`GOOGLE_GENERATIVE_AI_API_KEY`).
- You can swap providers anytime with `LLM_PROVIDER=anthropic|openai|openrouter` + the matching key.
- Without any key set, `/generate` gracefully falls back to live public-signal heuristic mode.

### 3. Deploy to Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import `skyweb00092-sketch/rebuildable`.
2. Add environment variables:
   - `NEXT_PUBLIC_SITE_URL` = `https://your-domain.com`
   - `DATABASE_URL` = `libsql://...`
   - `DATABASE_AUTH_TOKEN` = `...`
   - `GOOGLE_GENERATIVE_AI_API_KEY` = `...`
3. Deploy. Verify health at `https://your-domain.com/api/health` and security headers (A+ grade) at [securityheaders.com](https://securityheaders.com).

> **Note:** Do **not** set `ALLOW_IFRAME_PREVIEW=1` in production — omitting it enables strict `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'`.

## Option B: Docker (Fly.io / Railway / Self-hosted)
```bash
docker build -t rebuildable .
docker run -p 3000:3000 \
  -e NEXT_PUBLIC_SITE_URL=https://your-domain.com \
  -e GOOGLE_GENERATIVE_AI_API_KEY=... \
  -v rebuildable_data:/app/data/db \
  rebuildable
```
The container includes a built-in `HEALTHCHECK` against `/api/health`.
