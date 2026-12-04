import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";
import { buildRobotsPolicy, isPrivateIp, normalizeTargetUrl, safeFetch } from "../src/lib/fetcher";
import { verifyGrounding } from "../src/lib/grounding";
import { getTrustedClientIp, UNTRUSTED_PROXY_BUCKET } from "../src/lib/client-ip";
import type { Teardown } from "../src/lib/schema";

async function main() {
  // 1. Direct private / benchmarking / IPv4-mapped IPv6 blocking
  const mustBlockIps = [
    "127.0.0.1",
    "169.254.169.254",
    "10.0.0.1",
    "0.0.0.0",
    "100.64.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "198.18.0.1",
    "198.19.255.254",
    "224.0.0.1",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "::ffff:c612:0001",
  ];
  for (const ip of mustBlockIps) {
    assert.equal(isPrivateIp(ip), true, `Expected ${ip} to be blocked as private/reserved`);
  }

  const mustAllowIps = ["1.1.1.1", "8.8.8.8", "140.82.121.4", "2606:4700:4700::1111"];
  for (const ip of mustAllowIps) {
    assert.equal(isPrivateIp(ip), false, `Expected public IP ${ip} to be allowed`);
  }

  for (const badHost of ["http://127.0.0.1:9999", "http://198.18.0.1/", "http://[::ffff:127.0.0.1]/", "http://localhost/"]) {
    assert.throws(() => normalizeTargetUrl(badHost), /not allowed|local|private|public domain/i, `Expected ${badHost} to be rejected`);
  }
  console.log("✓ IPv4/IPv6/CIDR & 198.18/15 SSRF blocks passed");

  // 2. Trusted client IP ignores spoofable x-forwarded-for outside Vercel/trusted proxy
  const fakeReq = (hdrs: Record<string, string>) =>
    ({ headers: new Headers(hdrs) }) as unknown as NextRequest;
  const savedVercel = process.env.VERCEL;
  const savedTrust = process.env.TRUST_PROXY;
  delete process.env.VERCEL;
  delete process.env.TRUST_PROXY;
  assert.equal(getTrustedClientIp(fakeReq({ "x-forwarded-for": "1.2.3.4" })), UNTRUSTED_PROXY_BUCKET);
  assert.equal(getTrustedClientIp(fakeReq({ "x-forwarded-for": "5.6.7.8" })), UNTRUSTED_PROXY_BUCKET);
  process.env.VERCEL = "1";
  assert.equal(getTrustedClientIp(fakeReq({ "x-vercel-forwarded-for": "203.0.113.9, 10.0.0.1" })), "203.0.113.9");
  if (savedVercel !== undefined) process.env.VERCEL = savedVercel; else delete process.env.VERCEL;
  if (savedTrust !== undefined) process.env.TRUST_PROXY = savedTrust; else delete process.env.TRUST_PROXY;
  console.log("✓ Trusted client IP rejects spoofable x-forwarded-for outside managed proxies");

  // 3. Polite robots.txt: apex -> www redirect origin normalization + HTML challenge rejection
  const wwwPolicy = buildRobotsPolicy("https://www.example.com", "User-agent: *\nDisallow: /\n", "text/plain");
  assert.equal(wwwPolicy.isAllowed("https://example.com/pricing"), false, "Apex URL evaluated against www Disallow: / must be blocked");
  assert.equal(wwwPolicy.isAllowed("https://www.example.com/pricing"), false, "www URL evaluated against Disallow: / must be blocked");

  const htmlChallenge = buildRobotsPolicy(
    "https://www.example.com",
    "<!DOCTYPE html><html><body>Just a moment...</body></html>",
    "text/html; charset=utf-8",
  );
  assert.equal(htmlChallenge.isAllowed("https://www.example.com/"), false, "HTML challenge page returned with 200 on robots.txt must be conservatively disallowed");
  console.log("✓ Final-origin robots.txt & HTML challenge rejection passed");

  // 4. DNS rebinding IP-pinning proof: DNS flips 1.1.1.1 -> 127.0.0.1 on call #2; safeFetch must call DNS ONCE and pin 1.1.1.1
  let dnsCalls = 0;
  let socketPinnedIp = "";
  const rebindingLookup = async () => {
    dnsCalls += 1;
    if (dnsCalls === 1) return [{ address: "1.1.1.1", family: 4 as const }];
    return [{ address: "127.0.0.1", family: 4 as const }];
  };
  const mockTransport = async (opts: { url: URL; pinned: { address: string; family: 4 | 6 } }) => {
    socketPinnedIp = opts.pinned.address;
    return {
      status: 200,
      headers: { "content-type": "text/plain" },
      body: "pinned-ok",
    };
  };
  const pinnedRes = await safeFetch("https://rebind-test.example/path", {
    lookupFn: rebindingLookup,
    transport: mockTransport,
  });
  assert.equal(pinnedRes.status, 200);
  assert.equal(dnsCalls, 1, "DNS lookup must run strictly ONCE per hop (no second lookup for rebinding)");
  assert.equal(socketPinnedIp, "1.1.1.1", "Socket connection must pin the exact pre-validated IP");
  console.log("✓ DNS rebinding IP-pinning verified (1 DNS call, pinned to 1.1.1.1)");

  // 5. Hop-by-hop redirect SSRF unit proof: 302 to 127.0.0.1 throws before connecting
  let reachedInternal = false;
  let blockedRedirect = false;
  try {
    await safeFetch("https://1.1.1.1/redirect-probe", {
      transport: async ({ url }) => {
        if (url.hostname === "127.0.0.1") {
          reachedInternal = true;
          return { status: 200, headers: {} as Record<string, string>, body: "secret" };
        }
        return {
          status: 302,
          headers: { location: "http://127.0.0.1:9999/via-redirect-probe" } as Record<string, string>,
          body: "",
        };
      },
    });
  } catch (e) {
    blockedRedirect = /private|local|not allowed/i.test(e instanceof Error ? e.message : String(e));
  }
  assert.equal(blockedRedirect, true, "302 redirect to 127.0.0.1 must throw SSRF error");
  assert.equal(reachedInternal, false, "Internal 127.0.0.1 target must receive ZERO requests");
  console.log("✓ Hop-by-hop redirect SSRF defense verified (0 internal hits)");

  // 6. Unified grounding verifier catches Round-1 & Round-2 claim+quote attacks
  const seed = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "seed", "resend.json"), "utf8")) as Teardown;
  const docs = [
    {
      source: { id: "S1", url: "https://resend.com/pricing", kind: "pricing" as const, title: "Pricing", fetchedAt: "2026-12-03", status: "fetched" as const },
      text: [
        "Resend offers unlimited team seats on Pro plans billed annually.",
        "Dedicated IPs are a $30/mo add-on on Scale.",
        "SAML SSO is available on Business and Enterprise plans; SCIM and audit logs are Enterprise only.",
        "Enterprise plans do not include self-hosted deployments.",
        "Standard rate limits cap burst API requests per second.",
      ].join("\n\n"),
    },
  ];
  const attacked: Teardown = {
    ...seed,
    sources: docs.map((d) => d.source),
    facts: [
      { id: "F1", claim: "Short quote bypass attempt", topic: "api", label: "stated", sourceId: "S1", quote: "api" },
      { id: "F2", claim: "Dedicated IPs are a $10/mo add-on on Scale", topic: "pricing", label: "stated", sourceId: "S1", quote: "Dedicated IPs are a $10/mo add-on on Scale" },
      { id: "F3", claim: "Unquoted stated claim", topic: "pricing", label: "stated", sourceId: "S1" },
      { id: "F4", claim: "Enterprise plans include self-hosted deployments", topic: "platform", label: "stated", sourceId: "S1", quote: "Enterprise plans include self-hosted deployments" },
      { id: "F5", claim: "Dedicated IPs are a $30/mo add-on on Scale.", topic: "pricing", label: "stated", sourceId: "S1", quote: "Dedicated IPs are a $30/mo add-on on Scale" },
      // Round-2 attacks:
      { id: "F6", claim: "Resend provides unlimited API requests", topic: "api", label: "stated", sourceId: "S1", quote: "unlimited API requests" },
      { id: "F7", claim: "SSO is free on every plan", topic: "security", label: "stated", sourceId: "S1", quote: "SAML SSO is available on Business and Enterprise plans" },
      { id: "F8", claim: "SCIM and audit logs are included on Business", topic: "security", label: "stated", sourceId: "S1", quote: "SCIM and audit logs are Enterprise only" },
      { id: "F9", claim: "SAML SSO is available on Plus plans", topic: "security", label: "stated", sourceId: "S1", quote: "SAML SSO is available on Business and Enterprise plans" },
      { id: "F10", claim: "Pro plans are billed monthly", topic: "pricing", label: "stated", sourceId: "S1", quote: "Resend offers unlimited team seats on Pro plans billed annually" },
    ],
  };
  const verified = verifyGrounding(attacked, docs);
  assert.equal(verified.teardown.facts[0].label, "inferred", "Short 'api' stated quote must be downgraded");
  assert.equal(verified.teardown.facts[1].label, "inferred", "Price mutation $30 -> $10 must be downgraded");
  assert.equal(verified.teardown.facts[2].label, "inferred", "Unquoted stated fact must be downgraded");
  assert.equal(verified.teardown.facts[3].label, "inferred", "Negation polarity flip must be downgraded");
  assert.equal(verified.teardown.facts[4].label, "stated", "Accurate verbatim claim+quote must remain stated");
  assert.equal(verified.teardown.facts[5].label, "inferred", "Scattered words ('unlimited API requests') must be downgraded");
  assert.equal(verified.teardown.facts[6].label, "inferred", "Fabricated claim under real quote must be downgraded");
  assert.equal(verified.teardown.facts[7].label, "inferred", "Tier swap Enterprise -> Business must be downgraded");
  assert.equal(verified.teardown.facts[8].label, "inferred", "Tier swap Business -> Plus must be downgraded");
  assert.equal(verified.teardown.facts[9].label, "inferred", "Billing period swap annually -> monthly must be downgraded");
  console.log("✓ Unified grounding verifier Round-1 + Round-2 adversarial checks passed");

  console.log("✓ All security, DNS-rebinding & claim-to-quote assertions passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
