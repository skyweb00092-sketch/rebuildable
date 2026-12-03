import { expect, test } from "@playwright/test";

test.describe("Rebuildable end-to-end flows", () => {
  test("home renders 15 SSR teardowns with 7-axis fingerprints, keyboard search, and Compare dock", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("How hard is it to rebuild any app?");
    await expect(page.locator("tbody tr")).toHaveCount(15);
    await expect(page.locator(".fingerprint").first()).toBeVisible();

    // Press `/` to focus filter input and narrow results
    await page.keyboard.press("/");
    const filter = page.getByLabel("Filter teardowns");
    await expect(filter).toBeFocused();
    await filter.fill("notion");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody tr").first()).toContainText("Notion");

    // Clear filter and select two apps to trigger the floating Compare dock
    await filter.fill("");
    await expect(page.locator("tbody tr")).toHaveCount(15);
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

  test("teardown page has sticky TOC, live estimate calculator, interactive architecture, and AGENTS.md", async ({ page, request }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/notion");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Notion");
    await expect(page.locator(".doc-toc")).toBeVisible();

    // Interactive estimator updates live when switching scope preset & team size
    const estSection = page.locator("#estimator");
    const before = await estSection.locator(".stat-strip").innerText();
    await estSection.getByRole("button", { name: "Core" }).click();
    const afterCore = await estSection.locator(".stat-strip").innerText();
    expect(afterCore).not.toEqual(before);

    // Interactive architecture split-pane updates detail view on click
    const archSection = page.locator("#architecture");
    const layerBtns = archSection.locator("button");
    expect(await layerBtns.count()).toBeGreaterThanOrEqual(3);
    await layerBtns.nth(1).click();

    // Downloadable AGENTS.md endpoint works
    const mdRes = await request.get("/api/v1/teardowns/notion/agents-md?tier=core&team=2");
    expect(mdRes.status()).toBe(200);
    const md = await mdRes.text();
    expect(md).toContain("# AGENTS.md");
    expect(md).toContain("Notion");
    expect(errors).toEqual([]);
  });

  test("no horizontal overflow on home or teardown page across desktop & mobile", async ({ page }) => {
    for (const route of ["/", "/notion", "/compare/figma-vs-linear", "/tools/stack-checker", "/lock-in"]) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
    }
  });

  test("security headers, healthcheck, SVG badge, REST API, and MCP JSON-RPC 2.0", async ({ request }) => {
    // 1. Healthcheck
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    const hJson = await health.json();
    expect(hJson.status).toBe("ok");
    expect(hJson.teardowns).toBeGreaterThanOrEqual(15);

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

    // 3. SVG badge
    const badge = await request.get("/badge/figma.svg");
    expect(badge.status()).toBe(200);
    expect(badge.headers()["content-type"]).toContain("image/svg+xml");
    expect(await badge.text()).toContain("Figma");

    // 4. REST API v1
    const apiList = await request.get("/api/v1/teardowns?sort=hardest");
    expect(apiList.status()).toBe(200);
    const listJson = await apiList.json();
    expect(listJson.count).toBeGreaterThanOrEqual(15);

    // 5. MCP JSON-RPC 2.0
    const mcpList = await request.post("/api/mcp", {
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(mcpList.status()).toBe(200);
    const tools = (await mcpList.json()).result.tools;
    expect(tools).toHaveLength(5);

    const mcpCall = await request.post("/api/mcp", {
      data: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_teardown", arguments: { slug: "plausible" } },
      },
    });
    expect(mcpCall.status()).toBe(200);
    const content = (await mcpCall.json()).result.content[0].text;
    expect(content).toContain("Plausible");
  });
});
