import "server-only";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { Readable } from "node:stream";
import zlib from "node:zlib";
import robotsParser from "robots-parser";
import * as cheerio from "cheerio";

export const USER_AGENT = "RebuildableBot/1.0 (+https://rebuildable.dev/guardrails)";

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

function isPrivateIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a >= 224) return true; // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved / broadcast)
  return false;
}

function expandIpv6(rawIp: string): number[] | null {
  let ip = rawIp.trim().replace(/^\[|\]$/g, "");
  const zoneIdx = ip.indexOf("%");
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);
  if (!net.isIPv6(ip)) return null;

  // Convert embedded dotted-quad IPv4 suffix (e.g. ::ffff:127.0.0.1) to two 16-bit hex groups
  const lastColon = ip.lastIndexOf(":");
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes(".")) {
    const v4 = ip.slice(lastColon + 1);
    if (!net.isIPv4(v4)) return null;
    const [a, b, c, d] = v4.split(".").map(Number);
    const hi = ((a << 8) | b).toString(16);
    const lo = ((c << 8) | d).toString(16);
    ip = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = ip.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0) return null;
  if (halves.length === 1 && left.length !== 8) return null;

  const groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (groups.length !== 8) return null;

  const parsed: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    parsed.push(parseInt(g, 16));
  }
  return parsed;
}

/** Block private/loopback/link-local/reserved/mapped IPs to prevent SSRF when users submit arbitrary URLs. */
export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "");
  const bare = ip.includes("%") ? ip.slice(0, ip.indexOf("%")) : ip;
  if (net.isIPv4(bare)) {
    const [a, b, c, d] = bare.split(".").map(Number);
    return isPrivateIpv4Octets(a, b, c, d);
  }
  const g = expandIpv6(bare);
  if (!g) return true; // Fail closed on unparseable IP

  const allZeroPrefix6 = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0;
  // Unspecified :: and loopback ::1
  if (allZeroPrefix6 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return true;
  // Unique-local fc00::/7
  if ((g[0] & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((g[0] & 0xffc0) === 0xfe80) return true;
  // Multicast ff00::/8
  if ((g[0] & 0xff00) === 0xff00) return true;

  // IPv4-mapped ::ffff:0:0/96 (handles both ::ffff:127.0.0.1 and ::ffff:7f00:1)
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff) {
    return isPrivateIpv4Octets(g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff);
  }
  // IPv4-translated ::ffff:0:0:0/96
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0xffff && g[5] === 0) {
    return isPrivateIpv4Octets(g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff);
  }
  // NAT64 well-known prefix 64:ff9b::/96
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return isPrivateIpv4Octets(g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff);
  }
  // 6to4 2002::/16 (embeds IPv4 in g[1..2])
  if (g[0] === 0x2002) {
    return isPrivateIpv4Octets(g[1] >> 8, g[1] & 0xff, g[2] >> 8, g[2] & 0xff);
  }
  // Deprecated IPv4-compatible ::/96
  if (allZeroPrefix6) {
    return isPrivateIpv4Octets(g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff);
  }

  return false;
}

export function normalizeTargetUrl(raw: string): URL {
  let s = raw.trim();
  if (!s) throw new Error("Empty URL");
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = new URL(s);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http and https URLs are supported");
  const bare = u.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (net.isIP(bare) && isPrivateIp(bare)) {
    throw new SsrfBlockedError("Private IP addresses are not allowed");
  }
  if (
    !bare ||
    (!bare.includes(".") && !net.isIPv6(bare)) ||
    bare === "localhost" ||
    bare.endsWith(".localhost") ||
    bare.endsWith(".local") ||
    bare.endsWith(".internal")
  ) {
    throw new Error("Enter a public domain name");
  }
  return u;
}

export type PinnedAddress = {
  address: string;
  family: 4 | 6;
};

export type DnsLookupFn = (hostname: string) => Promise<PinnedAddress[]>;

async function defaultDnsLookup(hostname: string): Promise<PinnedAddress[]> {
  const addrs = await dns.lookup(hostname, { all: true }).catch(() => []);
  return addrs
    .filter((a) => a.family === 4 || a.family === 6)
    .map((a) => ({ address: a.address, family: a.family as 4 | 6 }));
}

let activeDnsLookup: DnsLookupFn = defaultDnsLookup;

/**
 * Test helper to override DNS resolution (e.g., to simulate DNS rebinding deterministically).
 * Pass `null` to restore the default `node:dns/promises` resolver.
 */
export function setDnsLookupForTesting(fn: DnsLookupFn | null): void {
  activeDnsLookup = fn ?? defaultDnsLookup;
}

export async function assertPublicHost(
  hostname: string,
  lookupFn: DnsLookupFn = activeDnsLookup,
): Promise<PinnedAddress> {
  const bare = hostname.trim().replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (!bare) throw new SsrfBlockedError("Empty hostname is not allowed");
  if (
    bare === "localhost" ||
    bare.endsWith(".localhost") ||
    bare.endsWith(".local") ||
    bare.endsWith(".internal")
  ) {
    throw new SsrfBlockedError("Private or local addresses are not allowed");
  }
  const literalFamily = net.isIP(bare);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isPrivateIp(bare)) throw new SsrfBlockedError("Private IP addresses are not allowed");
    return { address: bare, family: literalFamily };
  }
  const addrs = await lookupFn(bare).catch(() => []);
  if (!addrs.length) throw new Error(`Could not resolve ${bare}`);
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new SsrfBlockedError("Private or local addresses are not allowed");
  }
  const preferred = addrs.find((a) => a.family === 4) ?? addrs[0];
  const detectedFamily = net.isIP(preferred.address);
  if (detectedFamily !== 4 && detectedFamily !== 6) {
    throw new SsrfBlockedError("Resolved address is not a valid IP");
  }
  return { address: preferred.address, family: detectedFamily };
}

export type SafeFetchResult = {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  contentType: string;
};

export type PinnedHopRequest = {
  url: URL;
  pinned: PinnedAddress;
  method: "GET" | "HEAD";
  timeoutMs: number;
  maxBytes: number;
};

export type PinnedHopResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

export type PinnedTransportFn = (req: PinnedHopRequest) => Promise<PinnedHopResponse>;

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  method?: "GET" | "HEAD";
  maxRedirects?: number;
  lookupFn?: DnsLookupFn;
  transport?: PinnedTransportFn;
  onPin?: (info: { url: string; hostname: string; pinned: PinnedAddress }) => void;
};

const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Custom Node `net.connect` / `http.request` `lookup` callback that always returns the
 * already-validated pinned IP address without performing a second DNS lookup.
 */
export function createPinnedLookup(pinned: PinnedAddress): http.RequestOptions["lookup"] {
  return ((_hostname: string, optionsOrCb: unknown, maybeCb?: unknown) => {
    const cb = (typeof optionsOrCb === "function" ? optionsOrCb : maybeCb) as (
      err: NodeJS.ErrnoException | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number,
    ) => void;
    const opts =
      typeof optionsOrCb === "object" && optionsOrCb !== null
        ? (optionsOrCb as { all?: boolean })
        : undefined;
    process.nextTick(() => {
      if (opts?.all) {
        cb(null, [{ address: pinned.address, family: pinned.family }]);
      } else {
        cb(null, pinned.address, pinned.family);
      }
    });
  }) as http.RequestOptions["lookup"];
}

function defaultPinnedTransport({
  url,
  pinned,
  method,
  timeoutMs,
  maxBytes,
}: PinnedHopRequest): Promise<PinnedHopResponse> {
  return new Promise<PinnedHopResponse>((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const bareHostname = url.hostname.replace(/^\[|\]$/g, "");
    const isIpLiteral = net.isIP(bareHostname) !== 0;
    const port = url.port ? Number(url.port) : isHttps ? 443 : 80;
    const reqPath = `${url.pathname || "/"}${url.search || ""}`;

    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const cleanupTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const finishResolve = (res: PinnedHopResponse) => {
      if (settled) return;
      settled = true;
      cleanupTimer();
      resolve(res);
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanupTimer();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const headers: Record<string, string> = {
      host: url.host,
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8",
      "accept-encoding": "gzip, deflate, br",
      connection: "close",
    };

    const baseOpts: http.RequestOptions = {
      protocol: url.protocol,
      hostname: bareHostname,
      port,
      path: reqPath,
      method,
      headers,
      agent: false,
      lookup: createPinnedLookup(pinned),
    };

    const req = isHttps
      ? https.request({
          ...baseOpts,
          servername: isIpLiteral ? undefined : bareHostname,
        } as https.RequestOptions)
      : http.request(baseOpts);

    timer = setTimeout(() => {
      const err = new Error(`Request timed out after ${timeoutMs}ms`);
      finishReject(err);
      req.destroy(err);
    }, Math.max(1, timeoutMs));

    req.on("error", (err) => {
      finishReject(err);
    });

    req.on("response", (res) => {
      const status = res.statusCode ?? 0;
      const resHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.headers)) {
        if (typeof v === "string") {
          resHeaders[k.toLowerCase()] = v;
        } else if (Array.isArray(v)) {
          resHeaders[k.toLowerCase()] = v.join(", ");
        }
      }

      const isRedirect = REDIRECT_STATUSES.has(status) && Boolean(resHeaders["location"]);
      if (isRedirect || method === "HEAD" || maxBytes <= 0) {
        finishResolve({ status, headers: resHeaders, body: "" });
        res.resume();
        res.destroy();
        req.destroy();
        return;
      }

      const encoding = (resHeaders["content-encoding"] || "").toLowerCase().trim();
      let stream: Readable = res;
      let decompressor: zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null = null;
      if (encoding === "gzip" || encoding === "x-gzip") {
        decompressor = zlib.createGunzip();
        stream = res.pipe(decompressor);
      } else if (encoding === "deflate") {
        decompressor = zlib.createInflate();
        stream = res.pipe(decompressor);
      } else if (encoding === "br") {
        decompressor = zlib.createBrotliDecompress();
        stream = res.pipe(decompressor);
      }

      const chunks: Buffer[] = [];
      let total = 0;
      let rawBytes = 0;
      const maxRawBytes = Math.max(maxBytes * 2, 2_000_000);

      if (decompressor) {
        res.on("data", (rawChunk: Buffer) => {
          if (settled) return;
          rawBytes += rawChunk.byteLength;
          if (rawBytes > maxRawBytes) {
            finishResolve({
              status,
              headers: resHeaders,
              body: Buffer.concat(chunks).toString("utf8"),
            });
            decompressor?.destroy();
            res.destroy();
            req.destroy();
          }
        });
        decompressor.on("error", (err) => {
          if (settled) return;
          finishReject(err);
        });
      }

      res.on("error", (err) => {
        finishReject(err);
      });

      stream.on("data", (chunk: Buffer | string) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const remaining = maxBytes - total;
        if (buf.byteLength >= remaining) {
          if (remaining > 0) {
            chunks.push(buf.subarray(0, remaining));
            total += remaining;
          }
          finishResolve({
            status,
            headers: resHeaders,
            body: Buffer.concat(chunks).toString("utf8"),
          });
          decompressor?.destroy();
          res.destroy();
          req.destroy();
          return;
        }
        chunks.push(buf);
        total += buf.byteLength;
      });

      stream.on("end", () => {
        finishResolve({
          status,
          headers: resHeaders,
          body: Buffer.concat(chunks).toString("utf8"),
        });
      });

      stream.on("close", () => {
        if (!settled) {
          finishReject(new Error("Connection closed before response completed"));
        }
      });
    });

    req.end();
  });
}

export async function safeFetch(
  url: string,
  opts: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const maxBytes = opts.maxBytes ?? 600_000;
  const method = opts.method ?? "GET";
  const maxRedirects = Math.min(MAX_REDIRECTS, Math.max(0, opts.maxRedirects ?? MAX_REDIRECTS));
  const lookupFn = opts.lookupFn ?? activeDnsLookup;
  const transport = opts.transport ?? defaultPinnedTransport;

  let currentUrl: URL;
  try {
    currentUrl = new URL(url);
  } catch {
    throw new Error("Invalid URL");
  }
  if (currentUrl.protocol !== "http:" && currentUrl.protocol !== "https:") {
    throw new SsrfBlockedError("Only http and https URLs are supported");
  }

  const deadline = Date.now() + timeoutMs;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (currentUrl.protocol !== "http:" && currentUrl.protocol !== "https:") {
      throw new SsrfBlockedError("Blocked redirect to unsupported protocol");
    }

    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }

    // Resolve DNS ONCE per hop, validate public IP, and pin that exact IP onto the socket
    const pinned = await assertPublicHost(currentUrl.hostname, lookupFn);
    opts.onPin?.({ url: currentUrl.toString(), hostname: currentUrl.hostname, pinned });

    const res = await transport({
      url: currentUrl,
      pinned,
      method,
      timeoutMs: remainingMs,
      maxBytes,
    });

    const location = res.headers["location"];
    if (REDIRECT_STATUSES.has(res.status) && location) {
      if (hop >= maxRedirects) {
        throw new Error(`Too many redirects (max ${maxRedirects})`);
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new Error("Invalid redirect Location header");
      }
      if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
        throw new SsrfBlockedError("Blocked redirect to unsupported protocol");
      }
      currentUrl = nextUrl;
      continue;
    }

    return {
      url,
      finalUrl: currentUrl.toString(),
      status: res.status,
      headers: res.headers,
      body: res.body,
      contentType: res.headers["content-type"] || "",
    };
  }

  throw new Error(`Too many redirects (max ${maxRedirects})`);
}

export type RobotsPolicy = {
  isAllowed: (url: string) => boolean;
  raw: string | null;
  finalOrigin: string;
  blockedReason?: string;
};

function isHtmlChallengeOrPage(contentType: string, body: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/xhtml+xml")) return true;
  const trimmed = body.replace(/^\uFEFF/, "").trimStart().slice(0, 256).toLowerCase();
  return (
    trimmed.startsWith("<!doctype") ||
    trimmed.startsWith("<html") ||
    trimmed.startsWith("<head") ||
    trimmed.startsWith("<body")
  );
}

export function buildRobotsPolicy(robotsFinalUrl: string, body: string, contentType = "text/plain"): RobotsPolicy {
  const finalOrigin = new URL(robotsFinalUrl).origin;
  if (isHtmlChallengeOrPage(contentType, body)) {
    return {
      isAllowed: () => false,
      raw: null,
      finalOrigin,
      blockedReason: "robots.txt returned an HTML challenge or block page",
    };
  }

  const canonicalRobotsUrl = `${finalOrigin}/robots.txt`;
  const parser = robotsParser(canonicalRobotsUrl, body);
  return {
    isAllowed: (u: string) => {
      let evalUrl: string;
      try {
        const parsed = new URL(u, finalOrigin);
        // Evaluate on the resolved finalOrigin so apex->www redirects never return undefined due to origin mismatch
        evalUrl = `${finalOrigin}${parsed.pathname}${parsed.search}`;
      } catch {
        return false;
      }
      const uaAllowed = parser.isAllowed(evalUrl, USER_AGENT);
      const starAllowed = parser.isAllowed(evalUrl, "*");
      if (uaAllowed === false || starAllowed === false) return false;
      if (uaAllowed === undefined || starAllowed === undefined) return false;
      return true;
    },
    raw: body,
    finalOrigin,
  };
}

export async function loadRobots(origin: string): Promise<RobotsPolicy> {
  const normalizedOrigin = new URL(origin).origin;

  const fetchRobotsForOrigin = async (targetOrigin: string): Promise<SafeFetchResult | null> => {
    try {
      return await safeFetch(`${targetOrigin}/robots.txt`, { timeoutMs: 4000, maxBytes: 100_000 });
    } catch (e) {
      if (e instanceof SsrfBlockedError) throw e;
      return null;
    }
  };

  let res = await fetchRobotsForOrigin(normalizedOrigin);

  // If the initial origin's robots.txt failed or returned non-2xx (e.g. apex redirects on / to www),
  // probe the final origin via HEAD / and fetch robots.txt there.
  if (!res || res.status < 200 || res.status >= 300) {
    try {
      const headRes = await safeFetch(`${normalizedOrigin}/`, { timeoutMs: 4000, maxBytes: 0, method: "HEAD" });
      const headOrigin = new URL(headRes.finalUrl).origin;
      if (headOrigin !== normalizedOrigin) {
        const finalRes = await fetchRobotsForOrigin(headOrigin);
        if (finalRes) res = finalRes;
      }
    } catch (e) {
      if (e instanceof SsrfBlockedError) throw e;
    }
  }

  if (res && res.status >= 200 && res.status < 300) {
    return buildRobotsPolicy(res.finalUrl, res.body, res.contentType);
  }

  // Conservatively disallow when robots.txt itself is explicitly blocked (401/403)
  if (res && (res.status === 401 || res.status === 403)) {
    const finalOrigin = new URL(res.finalUrl).origin;
    return {
      isAllowed: () => false,
      raw: null,
      finalOrigin,
      blockedReason: `HTTP ${res.status} when fetching robots.txt`,
    };
  }

  const finalOrigin = res ? new URL(res.finalUrl).origin : normalizedOrigin;
  return { isAllowed: () => true, raw: null, finalOrigin };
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
