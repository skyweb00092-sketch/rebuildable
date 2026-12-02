import type { Metadata } from "next";
import { Kicker } from "@/components/ui";

export const metadata: Metadata = {
  title: "Is it legal to reverse engineer software?",
  description: "A plain-English overview of copyright, clean-room implementation, trademarks, patents, and terms of service. Not legal advice.",
};

export default function LegalGuidePage() {
  return (
    <section className="section">
      <div className="container narrow prose">
        <Kicker accent>Plain-English guide · Not legal advice</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Is it legal to reverse engineer or rebuild software?</h1>
        <p className="lede" style={{ marginTop: 10 }}>
          Studying how a public product behaves and building your own original implementation is very different from copying code, brand assets, or breaking access controls. Rules vary by jurisdiction—consult a qualified lawyer for your specific case.
        </p>

        <h2>Copyright protects expression, not ideas</h2>
        <p>
          In most jurisdictions, copyright covers specific source code, UI artwork, documentation copy, and assets—not the underlying functional idea of a Kanban board, calendar scheduler, or block editor. Writing original code from scratch (clean-room development) avoids copying protected expression.
        </p>

        <h2>Trademarks &amp; trade dress</h2>
        <p>
          Never copy a product&apos;s name, logo, distinctive color/visual identity, or marketing copy in a way that could confuse customers into thinking your product is affiliated with or endorsed by the original vendor.
        </p>

        <h2>Access controls, contracts &amp; patents</h2>
        <ul>
          <li><strong>Anti-circumvention laws (e.g. DMCA §1201):</strong> breaking DRM, encryption, or authentication gates can carry legal liability even when studying behavior.</li>
          <li><strong>Terms of Service / EULAs:</strong> commercial licenses often include contractual restrictions on decompilation or scraping; enforceability varies (e.g., EU Software Directive interoperability exceptions vs US contract law).</li>
          <li><strong>Patents &amp; licensed content:</strong> software patents and non-software moats (licensed catalogs, proprietary datasets) cannot be replicated merely by writing new code.</li>
        </ul>
      </div>
    </section>
  );
}
