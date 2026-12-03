import { expect, test } from "@playwright/test";

test.describe("Rebuildable end-to-end flows", () => {
  test("home renders 20 SSR teardowns with 7-axis fingerprints, keyboard search, and Compare dock", async ({ page, isMobile }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("How hard is it to rebuild any app?");
    await expect(page.locator("tbody tr")).toHaveCount(20);
    if (!isMobile) {
      await expect(page.locator(".fingerprint").first()).toBeVisible();
    } else {
      await expect(page.locator("tbody tr").first()).toContainText(/\/5/);
    }

    // Press `/` to focus filter input and narrow results
    await page.keyboard.press("/");
    const filter = page.getByLabel("Filter teardowns");
    await expect(filter).toBeFocused();
    await filter.fill("notion");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody tr").first()).toContainText("Notion");

    // Clear filter and select two apps to trigger the floating Compare dock
    await filter.fill("");
    await expect(page.locator("tbody tr")).toHaveCount(20);
    await page.getByLabel("Select Notion to compare").check();
    await page.getByLabel("Select Linear to compare").check();

    const dock = page.getByRole("region", { name: "Compare selection" });
    await expect(dock).toBeVisible();
    await expect(dock).toContainText("Notion vs Linear");
    await dock.getByRole("button", { name: /Compare/i }).click();

    await expect(page).toHaveURL(/\/compare\/notion-vs-linear/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Notion vs Linear");
    await expect(page.getByRole("img", { name: /Dimension radar chart/i })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("teardown page has sticky TOC, live estimator, failure-mode simulator, architectural twins & AGENTS.md", async ({ page, request }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/notion", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Notion");
    await expect(page.locator(".doc-toc")).toBeVisible();

    // Interactive estimator updates live when switching scope preset
    const estSection = page.locator("#estimator");
    const before = await estSection.locator(".stat-strip").innerText();
    await estSection.getByRole("button", { name: "Core" }).click();
    const afterCore = await estSection.locator(".stat-strip").innerText();
    expect(afterCore).not.toEqual(before);

    // Failure-Mode Simulator toggles stress scenarios inside Architecture section
    const archSection = page.locator("#architecture");
    await archSection.getByRole("button", { name: "10× Traffic" }).click();
    await expect(archSection).toContainText(/10× Traffic impact|bottleneck|watch/i);

    // Architectural twins rendered with Compare links
    const twinsSection = page.locator("#twins");
    await expect(twinsSection).toBeVisible();
    await expect(twinsSection.locator("tbody tr")).toHaveCount(3);

    // Fork-readiness link present for GitHub OSS alternatives
    await expect(page.locator("#alternatives").getByRole("link", { name: /Audit fork-readiness/i }).first()).toBeVisible();

    // Downloadable AGENTS.md endpoint works
    const mdRes = await request.get("/api/v1/teardowns/notion/agents-md?tier=core&team=2");
    expect(mdRes.status()).toBe(200);
    const md = await mdRes.text();
    expect(md).toContain("# AGENTS.md");
    expect(md).toContain("Notion");
    expect(errors).toEqual([]);
  });

  test("evals scorecard, fork-readiness tool, watchlist, and status telemetry pages render cleanly without overflow", async ({ page, isMobile }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    const routes = [
      "/",
      "/notion",
      "/compare/figma-vs-linear",
      "/tools/stack-checker",
      "/tools/fork-readiness",
      "/watchlist",
      "/evals",
      "/status",
      "/lock-in",
      "/developers",
    ];
    for (const route of routes) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
    }

    if (isMobile) {
      await page.goto("/", { waitUntil: "networkidle" });
      const menuBtn = page.getByRole("button", { name: /menu/i });
      await expect(menuBtn).toBeVisible();
      await menuBtn.click();
      await expect(page.locator("#mobile-nav-drawer")).toBeVisible();
      await expect(page.locator("#mobile-nav-drawer")).toContainText("GitHub fork-readiness");
      await expect(page.locator("#mobile-nav-drawer")).toContainText("Compare");
      await page.keyboard.press("Escape");
      await expect(page.locator("#mobile-nav-drawer")).toBeHidden();
    }

    await page.goto("/evals", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Evaluation scorecard/i);
    await expect(page.locator("body")).toContainText("100%");

    await page.goto("/watchlist", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Repo watchlist/i);

    await page.goto("/status", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/System status/i);
    await expect(page.locator("body")).toContainText("20 teardowns");
    expect(errors).toEqual([]);
  });

  test("security headers, health, evals, twins, redacted telemetry, locked cron (401), curated lock, SVG badge, REST API & 7 MCP tools", async ({ request }) => {
    // 1. Healthcheck
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    const hJson = await health.json();
    expect(hJson.status).toBe("ok");
    expect(hJson.teardowns).toBeGreaterThanOrEqual(20);

    // 2. Security headers
    const home = await request.get("/");
    const hdrs = home.headers();
    expect(hdrs["strict-transport-security"]).toContain("max-age=");
    expect(hdrs["content-security-policy"]).toContain("default-src 'self'");
    expect(hdrs["x-content-type-options"]).toBe("nosniff");
    expect(hdrs["referrer-policy"]).toBeTruthy();
    expect(hdrs["permissions-policy"]).toBeTruthy();
    expect(hdrs["x-powered-by"]).toBeUndefined();
    if (process.env.ALLOW_IFRAME_PREVIEW !== "1") {
      expect(hdrs["x-frame-options"]).toBe("DENY");
    }

    // 3. Evals API (unified production verifier stress suite)
    const evalsRes = await request.get("/api/v1/evals");
    expect(evalsRes.status()).toBe(200);
    const evalsJson = await evalsRes.json();
    expect(evalsJson.catalog.schemaPassRate).toBe(100);
    expect(evalsJson.groundingStress.passRate).toBe(100);
    expect(evalsJson.groundingStress.passed).toBeGreaterThanOrEqual(12);

    // 4. Twins API
    const twinsRes = await request.get("/api/v1/teardowns/linear/twins");
    expect(twinsRes.status()).toBe(200);
    const twinsJson = await twinsRes.json();
    expect(twinsJson.twins).toHaveLength(3);

    // 5. Redacted Telemetry & Fail-Closed Cron (401 without CRON_SECRET)
    const telRes = await request.get("/api/v1/telemetry");
    expect(telRes.status()).toBe(200);
    const telJson = await telRes.json();
    expect(telJson.counts.teardowns).toBeGreaterThanOrEqual(20);
    for (const j of telJson.recentJobs ?? []) {
      expect(j.input).toBeUndefined();
    }

    const cronRes = await request.get("/api/cron/recrawl?dry=1&limit=2");
    expect(cronRes.status()).toBe(401);

    // 6. Curated teardown protection (cannot overwrite curated Stripe anonymously)
    const overwriteRes = await request.post("/api/v1/teardowns", {
      data: { input: "stripe.com" },
    });
    expect([409, 503]).toContain(overwriteRes.status());
    const stripeCheck = await request.get("/api/v1/teardowns/stripe");
    expect(stripeCheck.status()).toBe(200);
    const stripeJson = await stripeCheck.json();
    expect(stripeJson.computed.score).toBe(5);

    // 7. SVG badge
    const badge = await request.get("/badge/figma.svg");
    expect(badge.status()).toBe(200);
    expect(badge.headers()["content-type"]).toContain("image/svg+xml");
    expect(await badge.text()).toContain("Figma");

    // 8. REST API v1
    const apiList = await request.get("/api/v1/teardowns?sort=hardest");
    expect(apiList.status()).toBe(200);
    const listJson = await apiList.json();
    expect(listJson.count).toBeGreaterThanOrEqual(20);

    // 9. MCP JSON-RPC 2.0 (7 tools)
    const mcpList = await request.post("/api/mcp", {
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(mcpList.status()).toBe(200);
    const tools = (await mcpList.json()).result.tools;
    expect(tools).toHaveLength(7);

    const mcpTwins = await request.post("/api/mcp", {
      data: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "find_architectural_twins", arguments: { slug: "linear", limit: 3 } },
      },
    });
    expect(mcpTwins.status()).toBe(200);
    const content = (await mcpTwins.json()).result.content[0].text;
    expect(content).toContain("similarityPct");
  });
});
