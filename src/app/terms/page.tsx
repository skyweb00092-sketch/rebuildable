import type { Metadata } from "next";
import { Kicker } from "@/components/ui";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <section className="section">
      <div className="container narrow prose">
        <Kicker>Legal</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Terms of Service</h1>
        <p style={{ marginTop: 14 }}>
          Rebuildable publishes engineering estimates derived from publicly accessible web pages, headers, and DNS records. Reports are provided “as is” for educational and planning purposes without warranties of accuracy or completeness.
        </p>
        <p>
          You agree not to abuse rate limits, submit private or unauthorized network addresses, or use Rebuildable outputs to copy proprietary code, assets, or trademarks. Rights holders with factual corrections may contact us to update or remove a listing.
        </p>
      </div>
    </section>
  );
}
