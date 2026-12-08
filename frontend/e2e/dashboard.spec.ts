import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { LinksResponse, ShortLink } from "../src/features/links/api";

const destination = "https://example.com/shortwave-demo?from=browser#details";
const screenshots = "../.local/playwright/screenshots";

async function capture(page: Page, file: string) {
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: join(screenshots, file), fullPage: true, animations: "disabled" });
}

async function checkAccessibility(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((item) => item.target) }))).toEqual([]);
}

async function noOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

function totals(page: Page) {
  return page.getByRole("definition");
}

test("real Worker dashboard and redirect journey, with mobile and 404 checks", async ({ page, context, browser, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const fixture = process.env.SHORTWAVE_DESTINATION_ORIGIN;
  if (!fixture) throw new Error("The isolated loopback destination is required.");
  const localDestination = `${fixture}/shortwave-demo?from=browser#details`;
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your links." })).toBeVisible();
  await expect(page.getByText("No links yet")).toBeVisible();
  await expect(totals(page)).toHaveText(["0", "0"]);
  await capture(page, "desktop-empty.png");
  await checkAccessibility(page);

  const input = page.getByRole("textbox", { name: "Destination URL" });
  await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS("outline-style", "solid");
  await input.fill(localDestination);
  const [created] = await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/links"),
    page.getByRole("button", { name: "Shorten link" }).click(),
  ]);
  expect(created.status()).toBe(201);
  const link: ShortLink = await created.json();
  const row = page.getByRole("table").getByRole("row").filter({ hasText: link.shortUrl });
  await expect(row).toContainText(localDestination);
  await expect(totals(page)).toHaveText(["1", "0"]);

  const copyButton = row.getByRole("button", { name: `Copy short link ${link.shortCode}` });
  await copyButton.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(copyButton).toBeFocused();
  await expect(copyButton).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(row.getByRole("status")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link.shortUrl);
  const head = await page.request.head(link.shortUrl, { maxRedirects: 0 });
  expect(head.status()).toBe(302);
  const afterHead: LinksResponse = await (await page.request.get("/api/links")).json();
  expect(afterHead.summary).toEqual({ totalLinks: 1, totalClicks: 0 });

  // Playwright defaults to treating each tab as focused. Use Chromium's actual tab focus.
  const dashboardSession = await context.newCDPSession(page);
  await dashboardSession.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  const [popup, redirect] = await Promise.all([
    page.waitForEvent("popup"),
    context.waitForEvent("response", (response) => response.url() === link.shortUrl && response.status() === 302),
    row.getByRole("link", { name: `Open short link ${link.shortCode} in a new tab` }).click(),
  ]);
  expect(redirect.headers().location).toBe(localDestination);
  await expect(popup.getByRole("heading", { name: "Fixture destination" })).toBeVisible();
  const popupSession = await context.newCDPSession(popup);
  await popupSession.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  await popup.bringToFront();
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false);
  const refresh = page.waitForResponse((response) => response.request().method() === "GET"
    && new URL(response.url()).pathname === "/api/links" && response.ok());
  await popup.close();
  await page.bringToFront();
  await refresh;
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
  await expect(totals(page)).toHaveText(["1", "1"]);
  await capture(page, "desktop-populated.png");

  await input.fill("https://example.com/trailing-space ");
  await page.getByRole("button", { name: "Shorten link" }).click();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveValue("https://example.com/trailing-space ");
  await expect(page.getByRole("alert")).toContainText("Remove spaces");
  await expect(page.getByText("Short link created")).not.toBeVisible();
  await expect(totals(page)).toHaveText(["1", "1"]);
  await capture(page, "validation-error.png");
  await checkAccessibility(page);

  const code = link.shortCode === "miss00" ? "miss01" : "miss00";
  const missing = await page.goto(`/${code}`);
  expect(missing?.status()).toBe(404);
  expect(missing?.headers()["cache-control"]).toBe("no-store");
  await expect(page.getByRole("heading", { name: "Short link not found" })).toBeVisible();
  await capture(page, "styled-404.png");
  await checkAccessibility(page);
  await page.keyboard.press("Tab");
  const back = page.getByRole("link", { name: "Back to Shortwave" });
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(totals(page)).toHaveText(["1", "1"]);
  await page.reload();
  await expect(page.getByRole("table")).toContainText(link.shortUrl);
  await expect(totals(page)).toHaveText(["1", "1"]);

  const mobile = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, reducedMotion: "reduce",
  });
  try {
    const mobilePage = await mobile.newPage();
    await mobilePage.goto("/");
    await expect(totals(mobilePage)).toHaveText(["1", "1"]);
    await expect(mobilePage.getByRole("table")).toContainText(localDestination);
    const copy = mobilePage.getByRole("button", { name: `Copy short link ${link.shortCode}` });
    expect((await copy.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await noOverflow(mobilePage);
    await capture(mobilePage, "mobile-populated.png");
    await checkAccessibility(mobilePage);
  } finally {
    await mobile.close();
  }
});

test("responsive stress at 1440, 1024, 390, and 320 pixels", async ({ page, baseURL }) => {
  const long = `https://example.com/${"long-segment-".repeat(49)}?ref=layout`;
  const links: ShortLink[] = Array.from({ length: 32 }, (_, index) => {
    const shortCode = `ui${index.toString().padStart(4, "0")}`;
    return {
      shortCode, shortUrl: `${baseURL}/${shortCode}`, originalUrl: index === 0 ? long : destination,
      clickCount: index === 0 ? 123_456_789_012 : 0, createdAt: "2026-12-07T18:00:00Z",
    };
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  // This layout-only stress case supplies extreme data. The real journeys use D1.
  await page.route("**/api/links", async (route) => {
    await gate;
    await route.fulfill({ json: { links, summary: { totalLinks: 32, totalClicks: 123_456_789_012 } } });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  try {
    await page.goto("/");
    await expect(page.getByText("Loading links…")).toBeVisible();
    await noOverflow(page);
  } finally {
    release();
  }
  await expect(totals(page)).toHaveText(["32", "123,456,789,012"]);
  await expect(page.getByRole("table").getByText(long)).toBeVisible();
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [320, 740]]) {
    await test.step(`${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await noOverflow(page);
      await expect(page.getByRole("button", { name: "Copy short link ui0000" })).toBeVisible();
    });
  }
});

test("Vite dashboard uses the trusted origin and handles clipboard rejection and genuine 404", async ({ page }) => {
  const vite = process.env.SHORTWAVE_VITE_ORIGIN;
  if (!vite) throw new Error("The isolated Vite server is required.");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
    });
  });
  await page.goto(vite);
  await expect(totals(page)).toHaveText(["0", "0"]);
  await page.getByRole("textbox", { name: "Destination URL" }).fill(destination);
  await page.getByRole("button", { name: "Shorten link" }).click();
  const row = page.getByRole("table").getByRole("row").filter({ hasText: destination });
  const open = row.getByRole("link", { name: /Open short link/ });
  await expect(open).toHaveAttribute("href", new RegExp(`^${vite.replaceAll(".", "\\.")}/[A-Za-z0-9]{6}$`));
  await row.getByRole("button", { name: /Copy short link/ }).click();
  await expect(row.getByRole("status")).toContainText("Select the short URL");
  await expect(totals(page)).toHaveText(["1", "0"]);
  const missing = await page.goto(`${vite}/invalid-length?via=vite`);
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Short link not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Shortwave" }).click();
  await expect(totals(page)).toHaveText(["1", "0"]);
});
