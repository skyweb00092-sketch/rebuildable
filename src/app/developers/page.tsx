import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { CopyButton } from "@/components/TeardownActions";

export const metadata: Metadata = {
  title: "REST API, CLI & MCP server for AI agents",
  description: "Query Rebuildable teardowns, analyze GitHub fork-readiness, find architectural twins, and scaffold clean-room starter repos via REST, CLI, or MCP.",
};

export default function DevelopersPage() {
  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        rebuildable: {
          url: `${SITE.url}/api/mcp`,
        },
      },
    },
    null,
    2,
  );

  const cliSnippet = `# Scaffold AGENTS.md, CLAUDE.md, ARCHITECTURE.md, DECISIONS.md & CHECKLIST.md
node packages/cli/bin/rebuildable.mjs init notion ./my-workspace --tier core --team 2
node packages/cli/bin/rebuildable.mjs compare notion linear
node packages/cli/bin/rebuildable.mjs show figma`;

  const curlMcp = `curl -s -X POST "${SITE.url}/api/mcp" \\
  -H "content-type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"find_architectural_twins","arguments":{"slug":"linear"}}}'`;

  return (
    <section className="section">
      <div className="container narrow">
        <h1 className="h1">REST API, CLI &amp; MCP server</h1>
        <p className="lede" style={{ marginTop: 10, marginBottom: 32 }}>
          Every teardown, deterministic score, architectural-twin lookup, stack check, and GitHub fork-readiness audit is accessible over HTTP JSON, from the terminal CLI, or natively inside Claude Code, Cursor, and Antigravity via MCP.
        </p>

        <div className="stack" style={{ "--gap": "36px" } as React.CSSProperties}>
          {/* CLI */}
          <section id="cli" className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <div className="row between">
              <h2 className="h2">Clean-room starter CLI</h2>
              <CopyButton text={cliSnippet} label="Copy commands" />
            </div>
            <p className="small muted">
              Zero-dependency Node CLI in <code>packages/cli</code>. Lists teardowns, compares two products in the terminal, or scaffolds an original starter folder (<code>AGENTS.md</code>, <code>CLAUDE.md</code>, <code>ARCHITECTURE.md</code>, <code>DECISIONS.md</code>, and <code>CHECKLIST.md</code>).
            </p>
            <pre className="codeblock">{cliSnippet}</pre>
          </section>

          {/* MCP */}
          <section id="mcp" className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <div className="row between">
              <h2 className="h2">MCP server (JSON-RPC 2.0)</h2>
              <CopyButton text={mcpConfig} label="Copy config" />
            </div>
            <p className="small muted">Connect Claude Code, Cursor, or Antigravity to <code>{SITE.url}/api/mcp</code>:</p>
            <pre className="codeblock">{mcpConfig}</pre>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tool</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td className="mono tiny">search_teardowns</td><td>Filter catalog by keyword, category, or max difficulty score</td></tr>
                  <tr><td className="mono tiny">get_teardown</td><td>Full evidence-cited teardown + computed scores &amp; timelines</td></tr>
                  <tr><td className="mono tiny">compare_teardowns</td><td>Side-by-side 7-dimension comparison of any two slugs</td></tr>
                  <tr><td className="mono tiny">find_architectural_twins</td><td>Surface closest structural twins across axes, stack &amp; bottlenecks</td></tr>
                  <tr><td className="mono tiny">get_agents_md</td><td>Generate a tailored <code>AGENTS.md</code> task breakdown</td></tr>
                  <tr><td className="mono tiny">check_website_stack</td><td>Polite public stack, DNS &amp; security header inspection</td></tr>
                  <tr><td className="mono tiny">analyze_github_repo</td><td>5-axis Fork-Readiness score (0–100) for any public GitHub repo</td></tr>
                </tbody>
              </table>
            </div>
            <pre className="codeblock">{curlMcp}</pre>
          </section>

          {/* REST API */}
          <section id="rest" className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <h2 className="h2">REST API v1</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Method &amp; Path</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td className="mono tiny">GET /api/v1/teardowns</td><td>List teardowns (<code>?q=&amp;category=&amp;score=&amp;sort=</code>)</td></tr>
                  <tr><td className="mono tiny">POST /api/v1/teardowns</td><td>Start live generation job (<code>{`{"input":"linear.app"}`}</code>)</td></tr>
                  <tr><td className="mono tiny">GET /api/jobs/:id/stream</td><td>Server-Sent Events stream of live generation progress</td></tr>
                  <tr><td className="mono tiny">GET /api/v1/teardowns/:slug</td><td>Full teardown + deterministic scores + versions + calibration</td></tr>
                  <tr><td className="mono tiny">GET /api/v1/teardowns/:slug/twins</td><td>Closest architectural twins by complexity &amp; bottleneck similarity</td></tr>
                  <tr><td className="mono tiny">GET /api/v1/teardowns/:slug/agents-md</td><td>Download tailored <code>AGENTS.md</code> or <code>CLAUDE.md</code></td></tr>
                  <tr><td className="mono tiny">POST /api/stack-check</td><td>Inspect any public URL&apos;s stack, DNS &amp; security headers</td></tr>
                  <tr><td className="mono tiny">POST /api/repo-analyze</td><td>Compute 0–100 Fork-Readiness score for any public GitHub repo</td></tr>
                  <tr><td className="mono tiny">GET /api/v1/evals</td><td>Automated eval report (schema, grounding, adversarial tests)</td></tr>
                  <tr><td className="mono tiny">GET /api/v1/telemetry</td><td>Live stage latency percentiles, job health &amp; cron history</td></tr>
                  <tr><td className="mono tiny">GET /api/health</td><td>Readiness probe for Docker/Vercel/uptime monitors</td></tr>
                  <tr><td className="mono tiny">GET /badge/:slug.svg</td><td>Dynamic SVG difficulty &amp; timeline badge</td></tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
