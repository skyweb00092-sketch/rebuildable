import type { Metadata } from "next";
import { StackCheckerClient } from "@/components/StackCheckerClient";
import { Faq, JsonLd, Kicker, faqJsonLd } from "@/components/ui";

export const metadata: Metadata = {
  title: "Website stack checker & security header grader",
  description: "Inspect any public website's frontend framework, CDN, payments, auth, analytics, DNS providers, and HTTP security header grade.",
};

const FAQ = [
  {
    q: "What signals does Stack Checker v2 inspect?",
    a: "It checks robots.txt first, makes one polite request to the homepage plus /.well-known/security.txt, and resolves public DNS (NS, MX, TXT). It matches ~75 technology signatures across response headers, HTML markers, script URLs, meta tags, cookies, and DNS verification records, and grades 7 core HTTP security headers.",
  },
  {
    q: "Why is the clone hint capped at 4?",
    a: "A single public fetch can only see the frontend surface and edge infrastructure—never internal databases, proprietary algorithms, or scale bottlenecks. For a full 1–5 engineering teardown, click 'Full AI teardown' after checking any site.",
  },
];

export default function StackCheckerPage() {
  return (
    <section className="section">
      <JsonLd data={faqJsonLd(FAQ)} />
      <div className="container narrow">
        <Kicker accent>Free tool · v2</Kicker>
        <h1 className="h1" style={{ marginTop: 6 }}>What is any website built with?</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 24 }}>
          Enter a public URL. We respect <code>robots.txt</code>, inspect headers, scripts, cookies, DNS MX/TXT/NS, and <code>security.txt</code>, grade its security headers, and compute a surface clone hint.
        </p>

        <StackCheckerClient />

        <div style={{ marginTop: 48 }}>
          <Kicker>How it works</Kicker>
          <h2 className="h2" style={{ marginTop: 4, marginBottom: 14 }}>Frequently asked</h2>
          <Faq items={FAQ} />
        </div>
      </div>
    </section>
  );
}
