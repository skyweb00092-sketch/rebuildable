import type { Metadata, Viewport } from "next";
import { Inter_Tight, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { SITE } from "@/lib/site";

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
    { media: "(prefers-color-scheme: light)", color: "#faf8f4" },
    { media: "(prefers-color-scheme: dark)", color: "#131110" },
  ],
};

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="var(--ink)" />
      <path d="M7 16.5V7.5h5.2a3 3 0 0 1 0 6H7m5 0 3.8 3" stroke="var(--paper)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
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
          <Link href="/teardowns">Teardowns</Link>
          <Link href="/compare">Compare</Link>
          <div className="nav-dd">
            <button className="navlink" aria-haspopup="true">Tools ▾</button>
            <div className="nav-dd-menu" role="menu">
              <Link href="/tools/estimate" role="menuitem"><strong>Estimate calculator</strong><span>Your team, your scope, your budget</span></Link>
              <Link href="/tools/stack-checker" role="menuitem"><strong>Stack checker</strong><span>What any site is built with</span></Link>
              <Link href="/lock-in" role="menuitem"><strong>Lock-in & portability</strong><span>How easy it is to leave each tool</span></Link>
              <Link href="/alternatives" role="menuitem"><strong>Open-source alternatives</strong><span>Self-hostable starting points</span></Link>
              <Link href="/badge" role="menuitem"><strong>Difficulty badges</strong><span>Embeddable SVG for READMEs</span></Link>
            </div>
          </div>
          <Link href="/build-logs">Build logs</Link>
          <Link href="/developers">API &amp; MCP</Link>
        </nav>
        <div className="header-cta">
          <Link href="/watchlist" className="btn ghost sm">Watchlist</Link>
          <Link href="/generate" className="btn accent sm">New teardown <span className="arrow">→</span></Link>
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
            <p className="small muted" style={{ marginTop: 12, maxWidth: 34 + "ch" }}>
              Engineering estimates built from public signals, with every claim tied to a source. Not verified internals, not legal advice.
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
            <Link href="/generate">Generate a teardown</Link>
            <Link href="/tools/estimate">Estimate calculator</Link>
            <Link href="/tools/stack-checker">Stack checker</Link>
            <Link href="/lock-in">Lock-in & portability</Link>
            <Link href="/alternatives">Open-source alternatives</Link>
            <Link href="/badge">Badges</Link>
          </div>
          <div>
            <h4>Developers</h4>
            <Link href="/developers">REST API</Link>
            <Link href="/developers#mcp">MCP server</Link>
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
        <div className="row between tiny muted">
          <span>© {new Date().getUTCFullYear()} {SITE.name}. Estimates from public sources.</span>
          <span className="mono">Built with the same engine it describes.</span>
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
