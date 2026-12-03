import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildRobotsPolicy, isPrivateIp, normalizeTargetUrl, safeFetch } from "../src/lib/fetcher";
import { verifyGrounding } from "../src/lib/grounding";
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

  // 2. Polite robots.txt: apex -> www redirect origin normalization + HTML challenge rejection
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

  // 3. Hop-by-hop redirect SSRF unit proof using mocked fetch returning a 302 to 127.0.0.1
  const origFetch = globalThis.fetch;
  let reachedInternal = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("127.0.0.1")) {
      reachedInternal = true;
      return new Response("secret internal response", { status: 200 });
    }
    return new Response("", {
      status: 302,
      headers: { location: "http://127.0.0.1:9999/via-redirect-probe" },
    });
  }) as typeof fetch;

  try {
    let blocked = false;
    try {
      await safeFetch("https://1.1.1.1/redirect-probe");
    } catch (e) {
      blocked = /private|local|not allowed/i.test(e instanceof Error ? e.message : String(e));
    }
    assert.equal(blocked, true, "302 redirect to 127.0.0.1 must throw SSRF error");
    assert.equal(reachedInternal, false, "Internal 127.0.0.1 target must receive ZERO requests");
  } finally {
    globalThis.fetch = origFetch;
  }
  console.log("✓ Hop-by-hop redirect SSRF defense verified (0 internal hits)");

  // 4. Unified grounding verifier catches short quote bypass, numeric mutation, and unquoted stated facts
  const seed = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "seed", "resend.json"), "utf8")) as Teardown;
  const docs = [
    {
      source: { id: "S1", url: "https://resend.com/pricing", kind: "pricing" as const, title: "Pricing", fetchedAt: "2026-12-03", status: "fetched" as const },
      text: "Resend offers a free tier with 3,000 emails per month. Dedicated IPs are a $30/mo add-on on Scale. Enterprise plans do not include self-hosted deployments.",
    },
  ];
  const attacked: Teardown = {
    ...seed,
    sources: docs.map((d) => d.source),
    facts: [
      { id: "F1", claim: "Short quote bypass attempt", topic: "api", label: "stated", sourceId: "S1", quote: "api" },
      { id: "F2", claim: "Price mutation attempt", topic: "pricing", label: "stated", sourceId: "S1", quote: "Dedicated IPs are a $10/mo add-on on Scale" },
      { id: "F3", claim: "Unquoted stated claim", topic: "pricing", label: "stated", sourceId: "S1" },
      { id: "F4", claim: "Negation flip attempt", topic: "platform", label: "stated", sourceId: "S1", quote: "Enterprise plans include self-hosted deployments" },
      { id: "F5", claim: "Valid verbatim quote", topic: "pricing", label: "stated", sourceId: "S1", quote: "Dedicated IPs are a $30/mo add-on on Scale" },
    ],
  };
  const verified = verifyGrounding(attacked, docs);
  assert.equal(verified.teardown.facts[0].label, "inferred", "Short 'api' stated quote must be downgraded");
  assert.equal(verified.teardown.facts[1].label, "inferred", "Price mutation $30 -> $10 must be downgraded");
  assert.equal(verified.teardown.facts[2].label, "inferred", "Unquoted stated fact must be downgraded");
  assert.equal(verified.teardown.facts[3].label, "inferred", "Negation polarity flip must be downgraded");
  assert.equal(verified.teardown.facts[4].label, "stated", "Accurate verbatim quote must remain stated");
  console.log("✓ Unified grounding verifier adversarial checks passed");

  console.log("✓ All security & grounding regression assertions passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
