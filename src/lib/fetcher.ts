import "server-only";
import dns from "node:dns/promises";
import net from "node:net";
import robotsParser from "robots-parser";
import * as cheerio from "cheerio";

export const USER_AGENT = "RebuildableBot/1.0 (+https://rebuildable.dev/guardrails)";

/** Block private/loopback/link-local IPs to prevent SSRF when users submit arbitrary URLs. */
function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const low = ip.toLowerCase();
  return low === "::1" || low.startsWith("fc") || low.startsWith("fd") || low.startsWith("fe80") || low.startsWith("::ffff:127.") || low.startsWith("::ffff:10.") || low.startsWith("::ffff:192.168.");
}

export function normalizeTargetUrl(raw: string): URL {
  let s = raw.trim();
  if (!s) throw new Error("Empty URL");
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = new URL(s);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http and https URLs are supported");
  if (!u.hostname.includes(".") || u.hostname === "localhost" || u.hostname.endsWith(".local") || u.hostname.endsWith(".internal")) {
    throw new Error("Enter a public domain name");
  }
  return u;
}

export async function assertPublicHost(hostname: string): Promise<void> {
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) throw new Error("Private IP addresses are not allowed");
    return;
  }
  const addrs = await dns.lookup(hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error(`Could not resolve ${hostname}`);
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new Error("Private or local addresses are not allowed");
  }
}

export type SafeFetchResult = {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  contentType: string;
};

export async function safeFetch(url: string, opts: { timeoutMs?: number; maxBytes?: number } = {}): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const maxBytes = opts.maxBytes ?? 600_000;
  const parsed = new URL(url);
  await assertPublicHost(parsed.hostname);

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      redirect: "follow",
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8" },
    });
    const finalParsed = new URL(res.url);
    if (finalParsed.hostname !== parsed.hostname) {
      await assertPublicHost(finalParsed.hostname);
    }
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          chunks.push(value);
          if (total >= maxBytes) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
      }
    }
    const body = Buffer.concat(chunks).toString("utf8");
    return { url, finalUrl: res.url, status: res.status, headers, body, contentType: headers["content-type"] || "" };
  } finally {
    clearTimeout(timer);
  }
}

export async function loadRobots(origin: string): Promise<{ isAllowed: (url: string) => boolean; raw: string | null }> {
  try {
    const res = await safeFetch(`${origin}/robots.txt`, { timeoutMs: 4000, maxBytes: 100_000 });
    if (res.status >= 200 && res.status < 300) {
      const parser = robotsParser(`${origin}/robots.txt`, res.body);
      return {
        isAllowed: (u) => parser.isAllowed(u, USER_AGENT) !== false && parser.isAllowed(u, "*") !== false,
        raw: res.body,
      };
    }
  } catch {
    // Missing robots.txt means default allow
  }
  return { isAllowed: () => true, raw: null };
}

export type DnsSignals = { mx: string[]; txt: string[]; ns: string[] };

export async function inspectDns(hostname: string): Promise<DnsSignals> {
  const apex = hostname.replace(/^www\./, "");
  const [mx, txt, ns] = await Promise.all([
    dns.resolveMx(apex).then((r) => r.map((x) => x.exchange.toLowerCase())).catch(() => [] as string[]),
    dns.resolveTxt(apex).then((r) => r.map((parts) => parts.join(""))).catch(() => [] as string[]),
    dns.resolveNs(apex).then((r) => r.map((x) => x.toLowerCase())).catch(() => [] as string[]),
  ]);
  return { mx, txt, ns };
}

export function extractReadableText(html: string): { title: string; description: string; text: string; links: string[] } {
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim() || $('meta[property="og:title"]').attr("content")?.trim() || "";
  const description =
    $('meta[name="description"]').attr("content")?.trim() || $('meta[property="og:description"]').attr("content")?.trim() || "";
  const links: string[] = [];
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (href) links.push(href);
  });
  $("script, style, noscript, svg, template, iframe").remove();
  const text = $("body")
    .text()
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12_000);
  return { title, description, text, links };
}
