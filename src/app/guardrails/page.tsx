import type { Metadata } from "next";
import { Kicker } from "@/components/ui";

export const metadata: Metadata = {
  title: "Positioning & guardrails",
  description: "What Rebuildable does, what it refuses to do, and how we respect robots.txt, public signals, and intellectual property.",
};

export default function GuardrailsPage() {
  return (
    <section className="section">
      <div className="container narrow prose">
        <Kicker accent>Guardrails</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>What Rebuildable is for — and where we draw the line</h1>

        <h2>Legitimate goals we support</h2>
        <ul>
          <li><strong>Interoperability &amp; education:</strong> understanding public system architecture, APIs, and engineering tradeoffs.</li>
          <li><strong>Open-source prior art:</strong> highlighting self-hostable community projects before anyone reinvents the wheel.</li>
          <li><strong>Original clean-room builds:</strong> helping builders scope original products inspired by customer problems, not copied code.</li>
        </ul>

        <h2>What we never do</h2>
        <ul>
          <li>We never log in, scrape behind paywalls, bypass authentication, or defeat access controls.</li>
          <li>We never redistribute proprietary source code, trademarks, design assets, or cracked binaries.</li>
          <li>We honour <code>robots.txt</code>, enforce SSRF protections, and rate-limit every fetch.</li>
          <li>We label every claim as <code>observed</code>, <code>stated</code>, or <code>inferred</code> — educational estimates, not verified internal disclosures.</li>
        </ul>
      </div>
    </section>
  );
}
