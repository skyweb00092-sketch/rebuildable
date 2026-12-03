import type { Metadata } from "next";
import Link from "next/link";
import { ForkReadinessClient } from "@/components/ForkReadinessClient";
import { Faq, JsonLd, faqJsonLd } from "@/components/ui";

export const metadata: Metadata = {
  title: "GitHub fork-readiness analyzer",
  description:
    "Score any public GitHub repository from 0 to 100 across commercial license gating, 30-day commit velocity, bus factor, community adoption, and maintenance hygiene.",
};

const FAQ = [
  {
    q: "How is the 0–100 Fork-Readiness score calculated?",
    a: "It sums five deterministic 20-point axes from live GitHub REST metadata: license permissiveness (MIT/Apache/BSD/ISC = 20, MPL-2.0 = 17, LGPL = 14, GPL = 8, AGPL = 4, source-available/unverified = 2, no license = 0), true 30-day commit velocity (up to 100+ commits/30d), bus factor (top contributor share among top-10 contributors), log-scaled community adoption (stars and forks), and maintenance hygiene (active status, description, license, tagged releases, and open-issues-to-stars ratio).",
  },
  {
    q: "How does the commercial license gate work?",
    a: "Before you fork a repo, you need to know if you can legally sell it. Strong copyleft licenses (AGPL, GPL) trigger a hard commercial gate that caps the total score at 64/100 and blocks a 'Strong fork candidate' verdict. Source-available (BSL/BUSL, SSPL, ELv2, Sustainable Use, FSL, Commons Clause), unverified (NOASSERTION), or missing licenses cap the total score at 59/100 so commercial blockers are never masked by high star counts.",
  },
  {
    q: "Are GitHub results cached?",
    a: "Yes. Public repository reports are cached for 1 hour to protect GitHub API rate limits. Click Re-analyze at any time to fetch fresh numbers directly from GitHub.",
  },
];

export default async function ForkReadinessPage({
  searchParams,
}: {
  searchParams: Promise<{ repo?: string }>;
}) {
  const sp = await searchParams;
  const initialRepo = typeof sp.repo === "string" ? sp.repo.trim() : "";

  return (
    <section className="section">
      <JsonLd data={faqJsonLd(FAQ)} />
      <div className="container narrow">
        <nav className="breadcrumbs" aria-label="Breadcrumb" style={{ marginBottom: 12 }}>
          <Link href="/">Index</Link>
          <span aria-hidden>/</span>
          <span>Tools</span>
          <span aria-hidden>/</span>
          <span style={{ color: "var(--ink)" }}>Fork readiness</span>
        </nav>

        <h1 className="h1">Is this open-source repo safe to fork?</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          Before you fork it, know if you can sell it. Paste any public GitHub repository to run a deterministic commercial license gate alongside 30-day commit velocity, bus factor, adoption, and release hygiene.
        </p>

        <ForkReadinessClient initialRepo={initialRepo} />

        <div style={{ marginTop: 48 }}>
          <h2 className="h2" style={{ marginBottom: 14 }}>Frequently asked</h2>
          <Faq items={FAQ} />
        </div>
      </div>
    </section>
  );
}
