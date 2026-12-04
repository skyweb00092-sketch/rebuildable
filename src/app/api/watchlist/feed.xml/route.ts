import { NextRequest } from "next/server";
import { listRepoAlerts } from "@/lib/repo";

export const dynamic = "force-dynamic";

function escXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Subscribable RSS 2.0 Repo Drift Alert Feed.
 * Filter by `?repo=owner/name` (for Slack `/feed subscribe`, Feedly, or webhooks),
 * or use the browser's `rb_device` watchlist cookie, or fall back to global repo drift alerts.
 */
export async function GET(req: NextRequest) {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin || "https://rebuildable.dev").replace(/\/$/, "");
  const repoParam = req.nextUrl.searchParams.get("repo")?.trim() || undefined;
  const deviceCookie = req.cookies.get("rb_device")?.value;
  const deviceId = !repoParam && deviceCookie && /^[a-f0-9-]{16,64}$/i.test(deviceCookie) ? deviceCookie : undefined;

  const alerts = await listRepoAlerts({ repo: repoParam, deviceId, limit: 40 });
  const title = repoParam
    ? `Rebuildable Repo Drift — ${repoParam}`
    : "Rebuildable Repo Watchlist — License & Fork Drift Alerts";
  const selfUrl = repoParam
    ? `${baseUrl}/api/watchlist/feed.xml?repo=${encodeURIComponent(repoParam)}`
    : `${baseUrl}/api/watchlist/feed.xml`;

  const itemsXml = alerts
    .map((a) => {
      const link = `${baseUrl}/tools/fork-readiness?repo=${encodeURIComponent(a.repo)}`;
      const pubDate = new Date(a.createdAt).toUTCString();
      const guid = `rebuildable-alert-${a.id}`;
      return [
        "    <item>",
        `      <title>${escXml(`[${a.severity.toUpperCase()}] ${a.repo}: ${a.change}`)}</title>`,
        `      <link>${escXml(link)}</link>`,
        `      <guid isPermaLink="false">${escXml(guid)}</guid>`,
        `      <pubDate>${escXml(pubDate)}</pubDate>`,
        `      <description>${escXml(`${a.change}. ${a.impact}`)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escXml(title)}</title>
    <link>${escXml(`${baseUrl}/watchlist`)}</link>
    <atom:link href="${escXml(selfUrl)}" rel="self" type="application/rss+xml" />
    <description>Automated license, commercial-gate, commit-velocity, bus-factor, and release drift alerts for watched GitHub repositories.</description>
    <language>en-us</language>
    <lastBuildDate>${escXml(new Date().toUTCString())}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
