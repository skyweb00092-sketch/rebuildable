import type { Metadata } from "next";
import Link from "next/link";
import { Kicker } from "@/components/ui";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Free directory, tools, and MCP access. Pro membership and API tiers for teams running unlimited live teardowns and scheduled watchlists.",
};

export default function PricingPage() {
  return (
    <section className="section">
      <div className="container narrow">
        <Kicker accent>Pricing</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Open research, simple upgrades</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 28 }}>
          Public teardowns, the interactive calculator, comparison radar, stack checker, and community build logs are free. Billing is intentionally stubbed in this open build so you can deploy and connect Stripe or Polar whenever you are ready.
        </p>

        <div className="grid c2">
          <div className="card">
            <Kicker>Community · Free</Kicker>
            <div className="num" style={{ fontSize: "2.2rem", fontWeight: 650, margin: "8px 0" }}>$0</div>
            <ul className="small muted" style={{ margin: "12px 0 20px 18px", padding: 0 }}>
              <li>All public teardowns &amp; cited evidence logs</li>
              <li>Interactive estimate calculator &amp; <code>AGENTS.md</code> export</li>
              <li>Compare mode, stack checker v2 &amp; SVG badges</li>
              <li>Live teardown generation (rate-limited)</li>
              <li>Public REST API &amp; MCP server</li>
            </ul>
            <Link href="/generate" className="btn ghost" style={{ width: "100%" }}>Start generating →</Link>
          </div>

          <div className="card raised" style={{ border: "1.5px solid var(--accent)" }}>
            <Kicker accent>Pro · Ready to wire to Stripe / Polar</Kicker>
            <div className="num" style={{ fontSize: "2.2rem", fontWeight: 650, margin: "8px 0" }}>$15 <span className="small muted">/ mo</span></div>
            <ul className="small muted" style={{ margin: "12px 0 20px 18px", padding: 0 }}>
              <li>Unlimited live LLM teardowns with priority queue</li>
              <li>Scheduled weekly watchlist re-crawls &amp; diff emails</li>
              <li>Deep architecture blueprints &amp; private team teardowns</li>
              <li>Higher REST API &amp; MCP rate limits</li>
              <li>Sponsor slot &amp; team seat management</li>
            </ul>
            <div className="callout accent small">
              Checkout stubbed for Phase 1–3 build. Connect Stripe or Polar webhooks to enable paid entitlements.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
