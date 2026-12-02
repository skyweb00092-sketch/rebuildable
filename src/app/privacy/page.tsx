import type { Metadata } from "next";
import { Kicker } from "@/components/ui";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <section className="section">
      <div className="container narrow prose">
        <Kicker>Legal</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>Privacy Policy</h1>
        <p style={{ marginTop: 14 }}>
          Rebuildable collects the minimum data needed to operate: an HTTP-only random device cookie if you use the watchlist feature, rate-limit counters by request IP, and any build logs you voluntarily submit.
        </p>
        <p>
          We do not run invasive session recordings or sell personal data. URLs submitted to the stack checker or live teardown generator are cached so future visitors benefit without re-crawling the target site.
        </p>
      </div>
    </section>
  );
}
