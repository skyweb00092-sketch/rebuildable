#!/usr/bin/env bash
set -euo pipefail
CLI="node packages/cli/bin/rebuildable.mjs"
TMP="/tmp/rebuildable-cli-test-$$"
trap 'rm -rf "$TMP"' EXIT

$CLI list | grep -q "notion"
$CLI search linear | grep -q "linear"
$CLI show notion | grep -q "Fork AppFlowy"
$CLI compare notion linear | grep -q "Delta"
$CLI init notion "$TMP" --tier core --team 2
for f in AGENTS.md CLAUDE.md ARCHITECTURE.md DECISIONS.md CHECKLIST.md; do
  [[ -s "$TMP/$f" ]] || { echo "FAIL missing $f"; exit 1; }
done
grep -q "2 devs" "$TMP/AGENTS.md"
echo "✓ CLI list, search, show, compare, and init passed (5 scaffolded files verified)"
