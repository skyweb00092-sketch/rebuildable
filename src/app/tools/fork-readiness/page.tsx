import type { Metadata } from "next";
import Link from "next/link";
import { ForkReadinessClient } from "@/components/ForkReadinessClient";
import { Faq, JsonLd, faqJsonLd } from "@/components/ui";

export const metadata: Metadata = {
  title: "GitHub fork-readiness analyzer",
  description:
    "Score any public GitHub repository from 0 to 100 across license permissiveness, commit velocity, bus factor, community adoption, and maintenance hygiene.",
};

const FAQ = [
  {
    q: "How is the 0–100 Fork-Readiness score calculated?",
    a: "It sums five deterministic 20-point axes from live GitHub REST metadata: license permissiveness (MIT/Apache/BSD/ISC = 20 down to BSL/SSPL/Custom/None = 4), commit velocity (recency of last push and 30-day commit cadence), bus factor (top contributor share among top-10 contributors), log-scaled community adoption (stars and forks), and maintenance hygiene (active status, description, license, tagged releases, and open-issues-to-stars ratio).",
  },
  {
    q: "Why do AGPL, GPL, BSL, and SSPL repositories score lower on license permissiveness?",
    a: "Fork-Readiness evaluates how safely a team can fork an open-source codebase into a commercial SaaS product. Permissive licenses (MIT, Apache-2.0, BSD, ISC) allow proprietary modifications with attribution, whereas copyleft (AGPL/GPL) and source-available licenses (BSL/SSPL) impose source-disclosure or non-compete constraints that require legal review or a commercial license.",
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
          Paste any public GitHub repository. We inspect its license, recent commit velocity, contributor concentration, adoption, and release hygiene to compute a deterministic 0–100 Fork-Readiness score.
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
