import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { CopyButton } from "@/components/TeardownActions";
import { Kicker } from "@/components/ui";

export const metadata: Metadata = {
  title: "REST API & MCP server for AI agents",
  description: "Query Rebuildable teardowns, compare products, inspect website stacks, and generate AGENTS.md plans over REST or MCP.",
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

  const curlList = `curl -s "${SITE.url}/api/v1/teardowns?sort=easiest" | jq '.teardowns[:3]'`;
  const curlSingle = `curl -s "${SITE.url}/api/v1/teardowns/calendly" | jq '.computed'`;
  const curlMcp = `curl -s -X POST "${SITE.url}/api/mcp" \\
  -H "content-type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_teardowns","arguments":{"query":"notion"}}}'`;

  return (
    <section className="section">
      <div className="container narrow">
        <Kicker accent>Developers &amp; agents</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>REST API &amp; MCP server</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 28 }}>
          Every teardown, deterministic score, stack check, and <code>AGENTS.md</code> plan is available programmatically over JSON or natively inside Claude Code, Cursor, and Antigravity via MCP.
        </p>

        <div className="stack" style={{ "--gap": "24px" } as React.CSSProperties}>
          <div className="card" id="mcp">
            <div className="row between" style={{ marginBottom: 10 }}>
              <div>
                <Kicker accent>Model Context Protocol (JSON-RPC 2.0)</Kicker>
                <h2 className="h2" style={{ marginTop: 4 }}>Connect your AI coding agent</h2>
              </div>
              <CopyButton text={mcpConfig} label="Copy config" />
            </div>
            <p className="small muted">Add this to your MCP client configuration (Claude Code, Cursor, Antigravity):</p>
            <pre className="codeblock" style={{ marginBottom: 14 }}>{mcpConfig}</pre>
            <div className="kicker" style={{ marginBottom: 8 }}>Exposed MCP tools</div>
            <ul className="small" style={{ margin: "0 0 14px 18px", padding: 0, color: "var(--ink-2)" }}>
              <li><code>search_teardowns</code> — filter catalog by keyword, category, or max difficulty score</li>
              <li><code>get_teardown</code> — full evidence-cited teardown + computed scores and timelines</li>
              <li><code>compare_teardowns</code> — side-by-side 7-dimension comparison of any two slugs</li>
              <li><code>get_agents_md</code> — generate a tailored <code>AGENTS.md</code> task breakdown</li>
              <li><code>check_website_stack</code> — live polite stack &amp; security header inspection for any URL</li>
            </ul>
            <pre className="codeblock">{curlMcp}</pre>
          </div>

          <div className="card">
            <Kicker accent>REST API v1</Kicker>
            <h2 className="h2" style={{ marginTop: 4, marginBottom: 14 }}>HTTP endpoints</h2>
            <div className="table-wrap" style={{ marginBottom: 16 }}>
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
                  <tr><td className="mono tiny">GET /api/v1/teardowns/:slug/agents-md</td><td>Download tailored <code>AGENTS.md</code> or <code>CLAUDE.md</code></td></tr>
                  <tr><td className="mono tiny">POST /api/stack-check</td><td>Inspect any public URL&apos;s stack, DNS &amp; security headers</td></tr>
                  <tr><td className="mono tiny">GET / POST /api/build-logs</td><td>Read or submit community build-calibration logs</td></tr>
                  <tr><td className="mono tiny">GET /badge/:slug.svg</td><td>Dynamic SVG difficulty &amp; timeline badge</td></tr>
                </tbody>
              </table>
            </div>
            <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
              <pre className="codeblock">{curlList}</pre>
              <pre className="codeblock">{curlSingle}</pre>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
