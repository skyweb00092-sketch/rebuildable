import { expect, test } from "@playwright/test";

test.describe("Rebuildable end-to-end flows", () => {
  test("home leads with live Fork-Readiness wedge, hides Menu on desktop, renders 20 blueprints, keyboard search & Compare dock", async ({ page, isMobile }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Before you fork it, know if you can sell it.");
    await expect(page.locator("tbody tr")).toHaveCount(20);

    if (!isMobile) {
      await expect(page.getByRole("button", { name: /menu/i })).toBeHidden();
      await expect(page.locator(".fingerprint").first()).toBeVisible();
    } else {
      await expect(page.getByRole("button", { name: /menu/i })).toBeVisible();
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
      await page.goto(route, { waitUntil: "load" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
      if (route === "/evals") {
        await expect(page.getByRole("heading", { level: 1 })).toContainText(/Evaluation scorecard/i);
        await expect(page.locator("body")).toContainText("18/18");
      } else if (route === "/watchlist") {
        await expect(page.getByRole("heading", { level: 1 })).toContainText(/Repo watchlist/i);
      } else if (route === "/status") {
        await expect(page.getByRole("heading", { level: 1 })).toContainText(/System status/i);
        await expect(page.locator("body")).toContainText("20 teardowns");
      }
    }

    if (isMobile) {
      await page.goto("/", { waitUntil: "load" });
      const menuBtn = page.getByRole("button", { name: /menu/i });
      await expect(menuBtn).toBeVisible();
      await menuBtn.click();
      await expect(page.locator("#mobile-nav-drawer")).toBeVisible();
      await expect(page.locator("#mobile-nav-drawer")).toContainText("GitHub fork-readiness");
      await expect(page.locator("#mobile-nav-drawer")).toContainText("Compare");
      await page.keyboard.press("Escape");
      await expect(page.locator("#mobile-nav-drawer")).toBeHidden();
    }
    expect(errors).toEqual([]);
  });

  test("security headers, health, 18-case evals, twins, redacted telemetry, locked cron, curated lock, RSS feed, REST API & MCP tools", async ({ request }) => {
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

    // 3. Evals API (18-case unified claim+quote verifier + 0 unquoted non-inferred facts)
    const evalsRes = await request.get("/api/v1/evals");
    expect(evalsRes.status()).toBe(200);
    const evalsJson = await evalsRes.json();
    expect(evalsJson.catalog.schemaPassRate).toBe(100);
    expect(evalsJson.catalog.unquotedNonInferredFacts).toBe(0);
    expect(evalsJson.groundingStress.passRate).toBe(100);
    expect(evalsJson.groundingStress.passed).toBeGreaterThanOrEqual(18);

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

    // 7. Subscribable RSS 2.0 Repo Drift Alert Feed
    const rssRes = await request.get("/api/watchlist/feed.xml");
    expect(rssRes.status()).toBe(200);
    expect(rssRes.headers()["content-type"]).toContain("application/rss+xml");
    const rssXml = await rssRes.text();
    expect(rssXml).toContain('<rss version="2.0"');
    expect(rssXml).toContain("Rebuildable Repo Watchlist");

    // 8. SVG badge
    const badge = await request.get("/badge/figma.svg");
    expect(badge.status()).toBe(200);
    expect(badge.headers()["content-type"]).toContain("image/svg+xml");
    expect(await badge.text()).toContain("Figma");

    // 9. REST API v1
    const apiList = await request.get("/api/v1/teardowns?sort=hardest");
    expect(apiList.status()).toBe(200);
    const listJson = await apiList.json();
    expect(listJson.count).toBeGreaterThanOrEqual(20);

    // 10. MCP JSON-RPC 2.0 (list 7 tools + exercise all offline-safe tools)
    const mcpList = await request.post("/api/mcp", {
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(mcpList.status()).toBe(200);
    const tools = (await mcpList.json()).result.tools;
    expect(tools).toHaveLength(7);

    const mcpCalls: Array<{ id: number; name: string; arguments: Record<string, unknown>; expectText: string }> = [
      { id: 2, name: "search_teardowns", arguments: { query: "notion" }, expectText: "Notion" },
      { id: 3, name: "get_teardown", arguments: { slug: "stripe" }, expectText: "Stripe" },
      { id: 4, name: "compare_teardowns", arguments: { slugA: "notion", slugB: "linear" }, expectText: "Linear" },
      { id: 5, name: "find_architectural_twins", arguments: { slug: "linear", limit: 3 }, expectText: "similarityPct" },
      { id: 6, name: "get_agents_md", arguments: { slug: "notion", tier: "core", teamSize: 2 }, expectText: "# AGENTS.md" },
    ];
    for (const c of mcpCalls) {
      const r = await request.post("/api/mcp", {
        data: { jsonrpc: "2.0", id: c.id, method: "tools/call", params: { name: c.name, arguments: c.arguments } },
      });
      expect(r.status(), `MCP ${c.name} status`).toBe(200);
      const text = (await r.json()).result.content[0].text;
      expect(text, `MCP ${c.name} output`).toContain(c.expectText);
    }

    // Also exercise analyze_github_repo input validation without needing live GitHub quota
    const badRepoMcp = await request.post("/api/mcp", {
      data: { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "analyze_github_repo", arguments: { repo: "not-a-valid-repo" } } },
    });
    expect(badRepoMcp.status()).toBe(200);
    const badRepoJson = await badRepoMcp.json();
    expect(Boolean(badRepoJson.error || badRepoJson.result?.isError)).toBe(true);
  });
});
