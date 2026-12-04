import type { Metadata, Viewport } from "next";
import { Inter_Tight, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { SITE } from "@/lib/site";
import { MobileNav } from "@/components/MobileNav";

const sans = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument-serif", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name}: ${SITE.tagline}`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  openGraph: { siteName: SITE.name, type: "website" },
  twitter: { card: "summary_large_image" },
  alternates: { canonical: "/" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f7f4" },
    { media: "(prefers-color-scheme: dark)", color: "#111213" },
  ],
};

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="var(--ink)" />
      <path d="M7 16.5V7.5h5.2a3 3 0 0 1 0 6H7m5 0 3.8 3" stroke="var(--bg)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17.2" cy="7.4" r="1.6" fill="var(--accent)" />
    </svg>
  );
}

function Header() {
  return (
    <header className="site-header">
      <div className="container inner">
        <Link href="/" className="brand" aria-label={`${SITE.name} home`}>
          <BrandMark />
          rebuildable
        </Link>
        <nav className="nav" aria-label="Primary">
          <Link href="/teardowns">Index</Link>
          <Link href="/compare">Compare</Link>
          <div className="nav-dd">
            <button type="button" className="navlink" aria-haspopup="true">Tools ▾</button>
            <div className="nav-dd-menu" role="menu">
              <Link href="/tools/fork-readiness" role="menuitem"><strong>GitHub fork-readiness</strong><span>License, velocity &amp; bus factor (0–100)</span></Link>
              <Link href="/tools/estimate" role="menuitem"><strong>Estimate calculator</strong><span>Team size, scope &amp; budget</span></Link>
              <Link href="/tools/stack-checker" role="menuitem"><strong>Stack checker</strong><span>Headers, scripts, DNS &amp; security</span></Link>
              <Link href="/lock-in" role="menuitem"><strong>Lock-in &amp; portability</strong><span>Export &amp; API signals</span></Link>
              <Link href="/alternatives" role="menuitem"><strong>Open-source alternatives</strong><span>Self-hostable prior art</span></Link>
              <Link href="/badge" role="menuitem"><strong>Difficulty badges</strong><span>Embeddable SVG for READMEs</span></Link>
              <Link href="/generate" role="menuitem"><strong>Teardown generator</strong><span>Analyze any public URL</span></Link>
            </div>
          </div>
          <Link href="/evals">Evals</Link>
          <Link href="/developers">API &amp; CLI</Link>
        </nav>
        <div className="header-cta">
          <Link href="/watchlist" className="btn ghost sm header-watchlist">Watchlist</Link>
          <Link href="/tools/fork-readiness" className="btn accent sm">Audit repo →</Link>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="cols">
          <div>
            <Link href="/" className="brand"><BrandMark /> rebuildable</Link>
            <p className="small muted" style={{ marginTop: 12, maxWidth: "34ch" }}>
              Live GitHub fork-readiness audits and curated SaaS build-vs-buy blueprints. Built from public signals; not verified internals or legal advice.
            </p>
          </div>
          <div>
            <h4>Explore</h4>
            <Link href="/teardowns">All teardowns</Link>
            <Link href="/teardowns?sort=hardest">Leaderboard</Link>
            <Link href="/compare">Compare</Link>
            <Link href="/build-logs">Build logs</Link>
            <Link href="/changes">Changelog</Link>
          </div>
          <div>
            <h4>Tools</h4>
            <Link href="/tools/fork-readiness">GitHub fork-readiness</Link>
            <Link href="/watchlist">Repo watchlist</Link>
            <Link href="/tools/estimate">Estimate calculator</Link>
            <Link href="/tools/stack-checker">Stack checker</Link>
            <Link href="/lock-in">Lock-in &amp; portability</Link>
            <Link href="/alternatives">Open-source alternatives</Link>
            <Link href="/badge">Badges</Link>
            <Link href="/generate">Generate a teardown</Link>
          </div>
          <div>
            <h4>Engineering</h4>
            <Link href="/evals">Eval scorecard</Link>
            <Link href="/status">System status</Link>
            <Link href="/developers">REST API, CLI &amp; MCP</Link>
            <Link href="/methodology">Methodology</Link>
          </div>
          <div>
            <h4>Company</h4>
            <Link href="/pricing">Pricing</Link>
            <Link href="/guardrails">Guardrails</Link>
            <Link href="/legal">Is it legal?</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
          </div>
        </div>
        <hr className="rule" style={{ margin: "32px 0 16px" }} />
        <div className="row between tiny faint">
          <span>© {new Date().getUTCFullYear()} {SITE.name}. Estimates from public sources.</span>
          <span className="mono">Deterministic rubric · Public GitHub signals · Open MCP</span>
        </div>
      </div>
    </footer>
  );
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body>
        <a href="#main" className="sr-only">Skip to content</a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
