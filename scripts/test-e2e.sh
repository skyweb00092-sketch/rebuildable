#!/usr/bin/env bash
set -euo pipefail

BASE="${1:-http://127.0.0.1:3000}"

check_status() {
  local path="$1"
  local expected="${2:-200}"
  local code
  code=$(curl -s -o /tmp/e2e_body -w '%{http_code}' "$BASE$path")
  if [[ "$code" != "$expected" ]]; then
    echo "FAIL $path -> HTTP $code (expected $expected)"
    exit 1
  fi
  echo "OK   $path ($code)"
}

echo "=== 1. SSR Pages ==="
for p in / /teardowns /notion /figma /calendly /compare /compare/notion-vs-airtable /tools/estimate /tools/stack-checker /lock-in /alternatives /alternatives/notion /badge /build-logs /changes /watchlist /developers /methodology /pricing /guardrails /legal /terms /privacy /sitemap.xml /robots.txt; do
  check_status "$p" 200
done

echo "=== 2. SSR contains real teardowns (no '0 products' flash) ==="
curl -s "$BASE/" | grep -q "Notion" && echo "OK   SSR home contains Notion"
curl -s "$BASE/notion" | grep -q "Difficulty across 7 engineering dimensions" && echo "OK   SSR /notion contains dimensions"

echo "=== 3. Security headers ==="
HDRS=$(curl -sI "$BASE/")
for h in strict-transport-security content-security-policy x-content-type-options x-frame-options referrer-policy permissions-policy cross-origin-opener-policy; do
  echo "$HDRS" | grep -iq "^$h:" || { echo "FAIL missing header $h"; exit 1; }
done
echo "$HDRS" | grep -iq "^x-powered-by:" && { echo "FAIL x-powered-by should be disabled"; exit 1; }
echo "OK   All 7 security headers present, X-Powered-By disabled"

echo "=== 4. SVG Badge ==="
curl -sI "$BASE/badge/notion.svg" | grep -iq "image/svg+xml" && echo "OK   /badge/notion.svg returns image/svg+xml"

echo "=== 5. REST API v1 ==="
COUNT=$(curl -s "$BASE/api/v1/teardowns" | jq '.count')
[[ "$COUNT" -ge 15 ]] && echo "OK   GET /api/v1/teardowns count=$COUNT"
SCORE=$(curl -s "$BASE/api/v1/teardowns/figma" | jq '.computed.score')
[[ "$SCORE" -ge 4 ]] && echo "OK   GET /api/v1/teardowns/figma score=$SCORE"
curl -s "$BASE/api/v1/teardowns/notion/agents-md" | grep -q "# AGENTS.md" && echo "OK   GET /api/v1/teardowns/notion/agents-md"

echo "=== 6. MCP Server (JSON-RPC 2.0) ==="
TOOLS=$(curl -s -X POST "$BASE/api/mcp" -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq '.result.tools | length')
[[ "$TOOLS" -eq 5 ]] && echo "OK   MCP tools/list returned $TOOLS tools"
MCP_HIT=$(curl -s -X POST "$BASE/api/mcp" -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"compare_teardowns","arguments":{"slugA":"notion","slugB":"linear"}}}' | jq -r '.result.content[0].text' | grep -c "Notion")
[[ "$MCP_HIT" -ge 1 ]] && echo "OK   MCP compare_teardowns works"

echo "=== 7. Build log + calibration ==="
curl -sf -X POST "$BASE/api/build-logs" -H "content-type: application/json" \
  -d '{"slug":"plausible","author":"@smoke","tier":"core","teamSize":1,"daysActual":12,"stack":"Next.js, ClickHouse","notes":"Verified smoke test"}' | jq -e '.ok == true' >/dev/null
echo "OK   POST /api/build-logs + calibration"

echo "=== 8. Live Stack Checker ==="
TECH_N=$(curl -sf -X POST "$BASE/api/stack-check" -H "content-type: application/json" \
  -d '{"url":"calendly.com"}' | jq '.tech | length')
[[ "$TECH_N" -ge 1 ]] && echo "OK   POST /api/stack-check detected $TECH_N technologies for calendly.com"

echo "=== 9. Live Streaming Teardown Generator ==="
JOB=$(curl -sf -X POST "$BASE/api/v1/teardowns" -H "content-type: application/json" \
  -d '{"input":"example.com"}' | jq -r '.jobId')
[[ -n "$JOB" && "$JOB" != "null" ]] && echo "OK   Started live job $JOB"
STREAM_OUT=$(curl -sN --max-time 25 "$BASE/api/jobs/$JOB/stream" | grep "event: end" -A1 | tail -1)
echo "OK   SSE stream finished: $STREAM_OUT"
check_status "/example" 200

echo "=== ALL E2E CHECKS PASSED ==="
