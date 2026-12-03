import "server-only";
import * as cheerio from "cheerio";
import { inspectDns, loadRobots, normalizeTargetUrl, safeFetch, type DnsSignals, type SafeFetchResult } from "./fetcher";

export type DetectedTech = {
  name: string;
  category:
    | "Web framework"
    | "UI library"
    | "CDN / Hosting"
    | "Auth / Identity"
    | "Payments"
    | "Analytics"
    | "Realtime"
    | "CMS / Builder"
    | "Backend / BaaS"
    | "Monitoring"
    | "Email / DNS"
    | "Marketing / Support";
  confidence: number;
  evidence: string;
};

export type SecurityHeaderCheck = {
  name: string;
  present: boolean;
  note: string;
};

export type StackReport = {
  url: string;
  host: string;
  checkedAt: string;
  title: string;
  status: number;
  robotsAllowed: boolean;
  securityTxt: boolean;
  tech: DetectedTech[];
  dns: DnsSignals;
  security: { score: number; grade: "A+" | "A" | "B" | "C" | "D" | "F"; checks: SecurityHeaderCheck[] };
  cloneHint: { score: 1 | 2 | 3 | 4; label: string; rationale: string[] };
};

type Rule = {
  name: string;
  category: DetectedTech["category"];
  headers?: [string, RegExp][];
  html?: RegExp[];
  scripts?: RegExp[];
  meta?: [string, RegExp][];
  cookies?: RegExp[];
  dnsMx?: RegExp[];
  dnsTxt?: RegExp[];
  dnsNs?: RegExp[];
};

const RULES: Rule[] = [
  // Frameworks & UI
  { name: "Next.js", category: "Web framework", headers: [["x-powered-by", /next\.js/i], ["x-nextjs-cache", /.+/]], html: [/__NEXT_DATA__|\/_next\/static\//], scripts: [/\/_next\/static\//] },
  { name: "Nuxt", category: "Web framework", headers: [["x-powered-by", /nuxt/i]], html: [/__NUXT__|\/_nuxt\//], scripts: [/\/_nuxt\//] },
  { name: "Remix", category: "Web framework", html: [/__remixContext|__remixManifest/] },
  { name: "Astro", category: "Web framework", meta: [["generator", /astro/i]], html: [/astro-island/] },
  { name: "SvelteKit", category: "Web framework", html: [/__sveltekit|data-sveltekit/] },
  { name: "Gatsby", category: "Web framework", meta: [["generator", /gatsby/i]], html: [/___gatsby/] },
  { name: "Ruby on Rails", category: "Web framework", headers: [["x-powered-by", /phusion passenger/i], ["x-runtime", /^\d+\.\d+$/]], meta: [["csrf-param", /authenticity_token/]] },
  { name: "Laravel", category: "Web framework", cookies: [/laravel_session|XSRF-TOKEN/i] },
  { name: "Django", category: "Web framework", cookies: [/csrftoken|sessionid/], html: [/csrfmiddlewaretoken/] },
  { name: "React", category: "UI library", html: [/data-reactroot|__reactFiber/], scripts: [/react(?:\.production|\.dom)/i] },
  { name: "Vue.js", category: "UI library", html: [/data-v-[0-9a-f]{6}/], scripts: [/vue(?:\.runtime)?(?:\.global)?\.prod/i] },
  { name: "Angular", category: "UI library", html: [/ng-version=["']\d/i] },
  { name: "HTMX", category: "UI library", html: [/hx-get=|hx-post=|hx-swap=/], scripts: [/htmx\.org|htmx\.min\.js/i] },
  { name: "Tailwind CSS", category: "UI library", html: [/class="[^"]*(?:sm:|md:|lg:|flex-col|tracking-tight|bg-slate-|text-zinc-)/] },

  // CMS / Hosted builders
  { name: "Webflow", category: "CMS / Builder", meta: [["generator", /webflow/i]], html: [/data-wf-site|assets\.website-files\.com|cdn\.prod\.website-files\.com/i] },
  { name: "Framer", category: "CMS / Builder", meta: [["generator", /framer/i]], html: [/framerusercontent\.com|data-framer-hydrate/i] },
  { name: "Shopify", category: "CMS / Builder", headers: [["x-shopid", /.+/], ["powered-by", /shopify/i]], html: [/cdn\.shopify\.com|Shopify\.theme/i] },
  { name: "WordPress", category: "CMS / Builder", meta: [["generator", /wordpress/i]], html: [/\/wp-content\/|\/wp-includes\//i] },
  { name: "Wix", category: "CMS / Builder", headers: [["x-wix-request-id", /.+/]], meta: [["generator", /wix\.com/i]], html: [/static\.wixstatic\.com/i] },
  { name: "Squarespace", category: "CMS / Builder", html: [/static1\.squarespace\.com|squarespace-cdn/i] },
  { name: "Ghost", category: "CMS / Builder", meta: [["generator", /ghost/i]], html: [/ghost-portal/i] },
  { name: "Contentful", category: "CMS / Builder", html: [/images\.ctfassets\.net|cdn\.contentful\.com/i] },
  { name: "Sanity", category: "CMS / Builder", html: [/cdn\.sanity\.io/i] },

  // CDN / Hosting
  { name: "Cloudflare", category: "CDN / Hosting", headers: [["server", /cloudflare/i], ["cf-ray", /.+/]], dnsNs: [/\.cloudflare\.com$/] },
  { name: "Vercel", category: "CDN / Hosting", headers: [["server", /vercel/i], ["x-vercel-id", /.+/]], dnsNs: [/vercel-dns\.com/] },
  { name: "Netlify", category: "CDN / Hosting", headers: [["server", /netlify/i], ["x-nf-request-id", /.+/]] },
  { name: "Amazon CloudFront", category: "CDN / Hosting", headers: [["via", /cloudfront/i], ["x-amz-cf-id", /.+/]] },
  { name: "Fastly", category: "CDN / Hosting", headers: [["x-served-by", /cache-/i], ["via", /varnish/i], ["x-fastly-request-id", /.+/]] },
  { name: "Fly.io", category: "CDN / Hosting", headers: [["fly-request-id", /.+/], ["server", /fly\//i]] },
  { name: "Render", category: "CDN / Hosting", headers: [["x-render-origin-server", /.+/]] },
  { name: "AWS Route 53", category: "CDN / Hosting", dnsNs: [/awsdns-/] },
  { name: "GitHub Pages", category: "CDN / Hosting", headers: [["server", /github\.com/i], ["x-github-request-id", /.+/]] },
  { name: "OpenNext", category: "CDN / Hosting", headers: [["x-opennext", /.+/]] },

  // Payments
  { name: "Stripe", category: "Payments", scripts: [/js\.stripe\.com/i], html: [/js\.stripe\.com|stripe\.com\/v3/i] },
  { name: "Paddle", category: "Payments", scripts: [/cdn\.paddle\.com/i], html: [/paddle\.com/i] },
  { name: "Lemon Squeezy", category: "Payments", scripts: [/assets\.lemonsqueezy\.com/i], html: [/lemonsqueezy\.com/i] },
  { name: "Polar", category: "Payments", html: [/polar\.sh/i] },
  { name: "PayPal", category: "Payments", scripts: [/paypal\.com\/sdk/i] },
  { name: "Adyen", category: "Payments", scripts: [/checkoutshopper-live\.adyen\.com/i] },

  // Auth / BaaS
  { name: "Clerk", category: "Auth / Identity", scripts: [/clerk\./i], html: [/__clerk|clerk\.accounts\.dev/i] },
  { name: "Auth0", category: "Auth / Identity", html: [/auth0\.com|cdn\.auth0\.com/i] },
  { name: "Okta", category: "Auth / Identity", html: [/oktacdn\.com|okta\.com/i] },
  { name: "Supabase", category: "Backend / BaaS", html: [/\.supabase\.co/i] },
  { name: "Firebase", category: "Backend / BaaS", scripts: [/gstatic\.com\/firebasejs/i], html: [/firebaseapp\.com|firebaseio\.com/i] },
  { name: "Convex", category: "Backend / BaaS", html: [/\.convex\.cloud/i] },
  { name: "Algolia", category: "Backend / BaaS", scripts: [/algolia/i], html: [/algolianet\.com|algolia\.net/i] },

  // Realtime
  { name: "Socket.IO", category: "Realtime", scripts: [/socket\.io/i], html: [/socket\.io/i] },
  { name: "Pusher", category: "Realtime", scripts: [/js\.pusher\.com/i] },
  { name: "Liveblocks", category: "Realtime", html: [/liveblocks\.io/i] },
  { name: "Ably", category: "Realtime", scripts: [/cdn\.ably\.io/i] },
  { name: "LiveKit", category: "Realtime", html: [/livekit\.cloud/i] },

  // Analytics & Monitoring
  { name: "PostHog", category: "Analytics", scripts: [/posthog\.com/i], html: [/us\.i\.posthog\.com|eu\.i\.posthog\.com|posthog\.init/i] },
  { name: "Plausible", category: "Analytics", scripts: [/plausible\.io\/js/i] },
  { name: "Google Analytics", category: "Analytics", scripts: [/googletagmanager\.com\/gtag|google-analytics\.com/i] },
  { name: "Google Tag Manager", category: "Analytics", scripts: [/googletagmanager\.com\/gtm\.js/i] },
  { name: "Segment", category: "Analytics", scripts: [/cdn\.segment\.com/i], html: [/analytics\.load\(/] },
  { name: "Amplitude", category: "Analytics", scripts: [/cdn\.amplitude\.com/i] },
  { name: "Mixpanel", category: "Analytics", scripts: [/cdn\.mxpnl\.com|mixpanel/i] },
  { name: "Vercel Analytics", category: "Analytics", scripts: [/va\.vercel-scripts\.com|vitals\.vercel-insights/i] },
  { name: "Sentry", category: "Monitoring", scripts: [/browser\.sentry-cdn\.com|sentry\.io/i], html: [/sentry-trace|ingest\.sentry\.io/i] },
  { name: "Datadog RUM", category: "Monitoring", scripts: [/datadoghq-browser-agent|dd-rum/i] },

  // Marketing / Support
  { name: "Intercom", category: "Marketing / Support", scripts: [/widget\.intercom\.io/i], html: [/intercomSettings/i] },
  { name: "Zendesk", category: "Marketing / Support", scripts: [/static\.zdassets\.com/i] },
  { name: "HubSpot", category: "Marketing / Support", scripts: [/js\.hs-scripts\.com|hs-analytics\.net/i] },
  { name: "Crisp", category: "Marketing / Support", scripts: [/client\.crisp\.chat/i] },
  { name: "Cloudflare Turnstile", category: "Auth / Identity", scripts: [/challenges\.cloudflare\.com\/turnstile/i] },
  { name: "reCAPTCHA", category: "Auth / Identity", scripts: [/google\.com\/recaptcha/i] },

  // Email / DNS (via MX & TXT)
  { name: "Google Workspace", category: "Email / DNS", dnsMx: [/google\.com$|googlemail\.com$/], dnsTxt: [/google-site-verification=/] },
  { name: "Microsoft 365", category: "Email / DNS", dnsMx: [/protection\.outlook\.com$/], dnsTxt: [/MS=ms\d+/] },
  { name: "Fastmail", category: "Email / DNS", dnsMx: [/messagingengine\.com$/] },
  { name: "Resend", category: "Email / DNS", dnsTxt: [/amazonses|resend/i], dnsMx: [/feedback-smtp\..*amazonses/i] },
  { name: "Postmark", category: "Email / DNS", dnsTxt: [/spf\.mtasv\.net/i] },
  { name: "SendGrid", category: "Email / DNS", dnsTxt: [/include:sendgrid\.net/i] },
  { name: "Mailgun", category: "Email / DNS", dnsTxt: [/include:mailgun\.org/i] },
  { name: "Atlassian / Jira", category: "Marketing / Support", dnsTxt: [/atlassian-domain-verification=/] },
  { name: "Notion", category: "Marketing / Support", dnsTxt: [/notion-domain-verification=/] },
  { name: "Linear", category: "Marketing / Support", dnsTxt: [/linear-domain-verification=/] },
  { name: "OpenAI", category: "Backend / BaaS", dnsTxt: [/openai-domain-verification=/] },
  { name: "Anthropic", category: "Backend / BaaS", dnsTxt: [/anthropic-domain-verification=/] },
];

export function gradeSecurityHeaders(headers: Record<string, string>) {
  const checks: SecurityHeaderCheck[] = [
    { name: "Strict-Transport-Security", present: Boolean(headers["strict-transport-security"]), note: "Forces HTTPS across visits" },
    { name: "Content-Security-Policy", present: Boolean(headers["content-security-policy"]), note: "Restricts script & frame origins" },
    { name: "X-Content-Type-Options", present: /nosniff/i.test(headers["x-content-type-options"] || ""), note: "Blocks MIME sniffing" },
    {
      name: "Clickjacking protection",
      present: Boolean(headers["x-frame-options"]) || /frame-ancestors/i.test(headers["content-security-policy"] || ""),
      note: "X-Frame-Options or CSP frame-ancestors",
    },
    { name: "Referrer-Policy", present: Boolean(headers["referrer-policy"]), note: "Controls referrer leakage" },
    { name: "Permissions-Policy", present: Boolean(headers["permissions-policy"]), note: "Disables unused browser APIs" },
    { name: "Cross-Origin-Opener-Policy", present: Boolean(headers["cross-origin-opener-policy"]), note: "Isolates browsing context" },
  ];
  const score = Math.round((checks.filter((c) => c.present).length / checks.length) * 100);
  const grade: StackReport["security"]["grade"] = score === 100 ? "A+" : score >= 85 ? "A" : score >= 70 ? "B" : score >= 50 ? "C" : score >= 30 ? "D" : "F";
  return { score, grade, checks };
}

export function detectFromSignals(res: SafeFetchResult, dns: DnsSignals): DetectedTech[] {
  const $ = cheerio.load(res.body);
  const scripts = $("script[src]")
    .map((_, el) => $(el).attr("src") || "")
    .get();
  const metas: Record<string, string> = {};
  $("meta[name]").each((_, el) => {
    const n = ($(el).attr("name") || "").toLowerCase();
    const c = $(el).attr("content") || "";
    if (n && c) metas[n] = c;
  });
  const setCookie = res.headers["set-cookie"] || "";
  const found: DetectedTech[] = [];

  for (const rule of RULES) {
    let confidence = 0;
    const ev: string[] = [];

    if (rule.headers) {
      for (const [k, rx] of rule.headers) {
        const val = res.headers[k];
        if (val && rx.test(val)) {
          confidence = Math.max(confidence, 95);
          ev.push(`header ${k}`);
        }
      }
    }
    if (rule.meta) {
      for (const [k, rx] of rule.meta) {
        const val = metas[k];
        if (val && rx.test(val)) {
          confidence = Math.max(confidence, 95);
          ev.push(`meta ${k}`);
        }
      }
    }
    if (rule.scripts) {
      for (const rx of rule.scripts) {
        if (scripts.some((s) => rx.test(s))) {
          confidence = Math.max(confidence, 90);
          ev.push("script src");
        }
      }
    }
    if (rule.cookies) {
      for (const rx of rule.cookies) {
        if (rx.test(setCookie)) {
          confidence = Math.max(confidence, 85);
          ev.push("cookie");
        }
      }
    }
    if (rule.html) {
      for (const rx of rule.html) {
        if (rx.test(res.body)) {
          confidence = Math.max(confidence, 80);
          ev.push("HTML marker");
        }
      }
    }
    if (rule.dnsMx) {
      for (const rx of rule.dnsMx) {
        if (dns.mx.some((m) => rx.test(m))) {
          confidence = Math.max(confidence, 95);
          ev.push("DNS MX");
        }
      }
    }
    if (rule.dnsTxt) {
      for (const rx of rule.dnsTxt) {
        if (dns.txt.some((t) => rx.test(t))) {
          confidence = Math.max(confidence, 85);
          ev.push("DNS TXT");
        }
      }
    }
    if (rule.dnsNs) {
      for (const rx of rule.dnsNs) {
        if (dns.ns.some((n) => rx.test(n))) {
          confidence = Math.max(confidence, 95);
          ev.push("DNS NS");
        }
      }
    }

    if (confidence > 0) {
      found.push({ name: rule.name, category: rule.category, confidence, evidence: [...new Set(ev)].join(", ") });
    }
  }

  return found.sort((a, b) => b.confidence - a.confidence || a.name.localeCompare(b.name));
}

function computeCloneHint(tech: DetectedTech[]): StackReport["cloneHint"] {
  const builders = tech.filter((t) => t.category === "CMS / Builder" && !["Contentful", "Sanity"].includes(t.name));
  const rationale: string[] = [];
  if (builders.length > 0 && !tech.some((t) => t.category === "Realtime" || t.category === "Backend / BaaS")) {
    rationale.push(`Built on hosted builder/CMS (${builders.map((b) => b.name).join(", ")}); custom backend or plugins are not visible from outside.`);
    return { score: 1, label: "Site / storefront surface", rationale };
  }
  let score = 1;
  const groups: { cat: DetectedTech["category"][]; label: string }[] = [
    { cat: ["Web framework", "UI library"], label: "Custom JavaScript application framework" },
    { cat: ["Payments"], label: "Integrated billing / payments surface" },
    { cat: ["Auth / Identity", "Backend / BaaS"], label: "Dedicated identity or BaaS layer" },
    { cat: ["Realtime"], label: "Real-time transport detected" },
  ];
  for (const g of groups) {
    const hit = tech.filter((t) => g.cat.includes(t.category));
    if (hit.length) {
      score = Math.min(4, score + 1);
      rationale.push(`${g.label}: ${hit.map((h) => h.name).join(", ")}`);
    }
  }
  if (!rationale.length) rationale.push("Minimal client signals visible on the homepage; backend complexity is unknown from a single fetch.");
  const labels = ["", "Thin surface", "Standard web app", "Multi-service app", "Complex client + services"];
  return { score: score as 1 | 2 | 3 | 4, label: labels[score], rationale };
}

export async function checkStack(rawInput: string): Promise<StackReport> {
  const url = normalizeTargetUrl(rawInput);
  const origin = url.origin;
  const [robots, initialDns] = await Promise.all([loadRobots(origin), inspectDns(url.hostname)]);
  if (!robots.isAllowed(url.toString())) {
    const reason = robots.blockedReason
      ? `${url.hostname} returned an unreadable robots.txt (${robots.blockedReason}). We conservatively stopped.`
      : `${url.hostname} disallows automated fetching in robots.txt. We respect robots.txt and stopped.`;
    throw new Error(reason);
  }
  const res = await safeFetch(url.toString(), { timeoutMs: 8000 });
  const finalParsed = new URL(res.finalUrl);
  const finalOrigin = finalParsed.origin;
  if (finalOrigin !== robots.finalOrigin) {
    const finalRobots = await loadRobots(finalOrigin);
    if (!finalRobots.isAllowed(res.finalUrl)) {
      const reason = finalRobots.blockedReason
        ? `${finalParsed.hostname} returned an unreadable robots.txt (${finalRobots.blockedReason}). We conservatively stopped.`
        : `${finalParsed.hostname} disallows automated fetching in robots.txt. We respect robots.txt and stopped.`;
      throw new Error(reason);
    }
  }
  const [secTxt, dns] = await Promise.all([
    safeFetch(`${finalOrigin}/.well-known/security.txt`, { timeoutMs: 3000, maxBytes: 10_000 })
      .then((r) => r.status >= 200 && r.status < 300 && /contact:/i.test(r.body))
      .catch(() => false),
    finalParsed.hostname.replace(/^www\./, "") !== url.hostname.replace(/^www\./, "")
      ? inspectDns(finalParsed.hostname)
      : Promise.resolve(initialDns),
  ]);
  const $ = cheerio.load(res.body);
  const title = $("title").first().text().trim() || finalParsed.hostname;
  const tech = detectFromSignals(res, dns);
  return {
    url: res.finalUrl,
    host: finalParsed.hostname,
    checkedAt: new Date().toISOString(),
    title,
    status: res.status,
    robotsAllowed: true,
    securityTxt: secTxt,
    tech,
    dns,
    security: gradeSecurityHeaders(res.headers),
    cloneHint: computeCloneHint(tech),
  };
}
