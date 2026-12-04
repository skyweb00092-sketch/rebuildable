import net from "node:net";
import type { NextRequest } from "next/server";

export const UNTRUSTED_PROXY_BUCKET = "direct-untrusted-proxy";

function normalizeValidIp(raw: string): string | null {
  let candidate = raw.trim();
  if (!candidate) return null;

  // Strip optional IPv6 brackets and/or port (e.g. "[2001:db8::1]:443" or "203.0.113.5:12345")
  if (candidate.startsWith("[")) {
    const end = candidate.indexOf("]");
    if (end !== -1) {
      candidate = candidate.slice(1, end);
    }
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.slice(0, candidate.lastIndexOf(":"));
  }

  // Strip IPv6 zone identifier if present
  const zoneIdx = candidate.indexOf("%");
  if (zoneIdx !== -1) {
    candidate = candidate.slice(0, zoneIdx);
  }

  if (net.isIP(candidate)) {
    return candidate.toLowerCase().slice(0, 128);
  }
  return null;
}

function extractFirstValidIp(headerValue: string | null): string | null {
  if (!headerValue) return null;
  for (const part of headerValue.split(",")) {
    const ip = normalizeValidIp(part);
    if (ip) return ip;
  }
  return null;
}

/**
 * Extract the client IP ONLY from headers injected by an explicitly trusted managed proxy.
 * Never trusts spoofable raw `x-forwarded-for` headers outside managed proxies.
 */
export function getTrustedClientIp(req: Pick<NextRequest, "headers">): string {
  if (process.env.VERCEL === "1") {
    const vercelIp = extractFirstValidIp(req.headers.get("x-vercel-forwarded-for"));
    if (vercelIp) return vercelIp;
  } else if (process.env.TRUST_PROXY === "cloudflare") {
    const cfIp = extractFirstValidIp(req.headers.get("cf-connecting-ip"));
    if (cfIp) return cfIp;
  } else if (process.env.TRUST_PROXY === "1") {
    const realIp = extractFirstValidIp(req.headers.get("x-real-ip"));
    if (realIp) return realIp;
  }
  return UNTRUSTED_PROXY_BUCKET;
}

/**
 * Build both per-client and shared-global rate-limit keys for a given scope.
 */
export function getRateLimitKeys(
  req: Pick<NextRequest, "headers">,
  scope: string,
): { clientKey: string; globalKey: string } {
  const cleanScope = scope.trim() || "default";
  const ip = getTrustedClientIp(req);
  return {
    clientKey: `${cleanScope}:${ip}`,
    globalKey: `${cleanScope}:__global__`,
  };
}
