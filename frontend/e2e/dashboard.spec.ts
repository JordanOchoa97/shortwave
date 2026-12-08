import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { LinkAnalytics, LinksResponse, ShortLink } from "../src/features/links/api";

const destination = "https://example.com/shortwave-demo?from=browser#details";
const screenshots = "../.local/playwright/screenshots";

async function capture(page: Page, file: string, fullPage = true) {
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: join(screenshots, file), fullPage, animations: "disabled" });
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

async function checkAnalytics(page: Page, code: string, count: number) {
  const dialog = page.getByRole("dialog", { name: "Link analytics" });
  await expect(dialog).toContainText(code);
  await expect(dialog.getByRole("definition")).toHaveText([String(count), String(count), (count / 7).toFixed(1)]);
  const data = dialog.getByRole("table", { name: "Daily click counts in UTC" });
  await expect(data.getByRole("cell")).toHaveText(["0", "0", "0", "0", "0", "0", String(count)]);
  const dates = await data.locator("time").evaluateAll((elements) => elements.map((element) => (element as HTMLTimeElement).dateTime));
  const last = Date.parse(`${dates.at(-1)}T00:00:00Z`);
  expect(dates).toEqual(Array.from({ length: 7 }, (_, index) => new Date(last - (6 - index) * 86_400_000).toISOString().slice(0, 10)));
  await expect(dialog.locator(".recharts-surface")).toBeVisible();
  return dialog;
}

test("real Worker dashboard and redirect journey, with mobile and 404 checks", async ({ page, context, browser, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const fixture = process.env.SHORTWAVE_DESTINATION_ORIGIN;
  if (!fixture) throw new Error("The isolated loopback destination is required.");
  const localDestination = `${fixture}/shortwave-demo?from=browser#details`;
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your links." })).toBeVisible();
  await expect(page.getByText("No links yet")).toBeVisible();
  await expect(totals(page)).toHaveText(["0", "0", "0"]);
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
  await expect(totals(page)).toHaveText(["1", "0", "0"]);

  const copyButton = row.getByRole("button", { name: `Copy short link ${link.shortCode}` });
  await copyButton.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(copyButton).toBeFocused();
  await expect(copyButton).toHaveCSS("outline-style", "solid");
  const actionSize = await copyButton.boundingBox();
  await page.keyboard.press("Enter");
  await expect(row.getByRole("status")).toHaveText("Copied");
  expect(await copyButton.boundingBox()).toEqual(actionSize);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link.shortUrl);
  const head = await page.request.head(link.shortUrl, { maxRedirects: 0 });
  expect(head.status()).toBe(302);
  const afterHead: LinksResponse = await (await page.request.get("/api/links")).json();
  expect(afterHead.summary).toEqual({ totalLinks: 1, totalClicks: 0, clicksToday: 0 });

  const analyticsButton = row.getByRole("button", { name: `View analytics for ${link.shortCode}` });
  await analyticsButton.focus();
  await page.keyboard.press("Enter");
  const emptyDialog = await checkAnalytics(page, link.shortCode, 0);
  await expect(emptyDialog.getByText("No clicks in this period.")).toBeVisible();
  const close = emptyDialog.getByRole("button", { name: "Close analytics" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(emptyDialog.locator(":focus")).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();
  await page.locator("#destination-url").evaluate((field) => (field as HTMLElement).focus());
  await expect(close).toBeFocused();
  await capture(page, "desktop-analytics-empty.png");
  await checkAccessibility(page);
  await page.keyboard.press("Escape");
  await expect(emptyDialog).not.toBeVisible();
  await expect(analyticsButton).toBeFocused();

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
  await expect(totals(page)).toHaveText(["1", "1", "1"]);
  await capture(page, "desktop-populated.png");
  await analyticsButton.click();
  const populatedDialog = await checkAnalytics(page, link.shortCode, 1);
  await capture(page, "desktop-analytics-populated.png");
  await checkAccessibility(page);
  await populatedDialog.getByRole("button", { name: "Close analytics" }).click();

  await input.fill("https://example.com/trailing-space ");
  await page.getByRole("button", { name: "Shorten link" }).click();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveValue("https://example.com/trailing-space ");
  await expect(page.getByRole("alert")).toContainText("Remove spaces");
  await expect(page.getByText("Short link created")).not.toBeVisible();
  await expect(totals(page)).toHaveText(["1", "1", "1"]);
  await expect(input).toHaveCSS("outline-color", "rgb(165, 29, 40)");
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
  await expect(totals(page)).toHaveText(["1", "1", "1"]);
  await page.reload();
  await expect(page.getByRole("table")).toContainText(link.shortUrl);
  await expect(totals(page)).toHaveText(["1", "1", "1"]);
  await analyticsButton.click();
  await (await checkAnalytics(page, link.shortCode, 1)).getByRole("button", { name: "Close analytics" }).click();

  const anotherDestination = `${fixture}/another-link`;
  await input.fill(anotherDestination);
  const [anotherResponse] = await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/links"),
    page.getByRole("button", { name: "Shorten link" }).click(),
  ]);
  const another: ShortLink = await anotherResponse.json();
  await page.getByRole("button", { name: `View analytics for ${another.shortCode}` }).click();
  await (await checkAnalytics(page, another.shortCode, 0)).getByRole("button", { name: "Close analytics" }).click();

  const mobile = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, reducedMotion: "reduce",
  });
  try {
    const mobilePage = await mobile.newPage();
    await mobilePage.goto("/");
    await expect(totals(mobilePage)).toHaveText(["2", "1", "1"]);
    await expect(mobilePage.getByRole("table")).toContainText(localDestination);
    const copy = mobilePage.getByRole("button", { name: `Copy short link ${link.shortCode}` });
    expect((await copy.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await noOverflow(mobilePage);
    await capture(mobilePage, "mobile-populated.png");
    await checkAccessibility(mobilePage);
    await mobilePage.getByRole("button", { name: `View analytics for ${link.shortCode}` }).click();
    const mobileDialog = await checkAnalytics(mobilePage, link.shortCode, 1);
    await capture(mobilePage, "mobile-analytics.png", false);
    await checkAccessibility(mobilePage);
    for (const [width, height] of [[320, 740], [1024, 768]]) {
      await mobilePage.setViewportSize({ width, height });
      await noOverflow(mobilePage);
      await expect.poll(() => mobileDialog.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0);
      await expect(mobileDialog.getByRole("table")).toBeVisible();
    }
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
    await route.fulfill({ json: { links, summary: { totalLinks: 32, totalClicks: 123_456_789_012, clicksToday: 50_000_123 } } });
  });
  const analytics: LinkAnalytics = {
    shortCode: "ui0000", totalClicks: 123_456_789_012, clicksToday: 50_000_123,
    dailyAverage: 50_000_123 / 7, timezone: "UTC",
    dailyClicks: Array.from({ length: 7 }, (_, index) => ({ date: `2026-12-0${index + 1}`, clickCount: index === 6 ? 50_000_123 : 0 })),
  };
  await page.route("**/api/links/ui0000/analytics", (route) => route.fulfill({ json: analytics }));
  await page.setViewportSize({ width: 320, height: 740 });
  try {
    await page.goto("/");
    await expect(page.getByText("Loading links…")).toBeVisible();
    await noOverflow(page);
  } finally {
    release();
  }
  await expect(totals(page)).toHaveText(["32", "123,456,789,012", "50,000,123"]);
  await expect(page.getByRole("table").getByText(long)).toBeVisible();
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [320, 740]]) {
    await test.step(`${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await noOverflow(page);
      await expect(page.getByRole("button", { name: "Copy short link ui0000" })).toBeVisible();
    });
  }
  await page.getByRole("button", { name: "View analytics for ui0000" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("definition").first()).toHaveText("123,456,789,012");
  await expect(dialog.getByRole("table").getByRole("cell").last()).toHaveText("50,000,123");
  await expect(dialog.locator(".recharts-surface")).toBeVisible();
  await expect.poll(() => dialog.evaluate((modal) => modal.scrollWidth - modal.clientWidth)).toBe(0);
  await page.keyboard.press("Escape");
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
  await expect(totals(page)).toHaveText(["0", "0", "0"]);
  await page.getByRole("textbox", { name: "Destination URL" }).fill(destination);
  await page.getByRole("button", { name: "Shorten link" }).click();
  const row = page.getByRole("table").getByRole("row").filter({ hasText: destination });
  const open = row.getByRole("link", { name: /Open short link/ });
  await expect(open).toHaveAttribute("href", new RegExp(`^${vite.replaceAll(".", "\\.")}/[A-Za-z0-9]{6}$`));
  await row.getByRole("button", { name: /Copy short link/ }).click();
  await expect(row.getByRole("status")).toContainText("Select the short URL");
  for (let index = 0; index < 3; index += 1) await page.keyboard.press("Tab");
  const manual = row.getByRole("textbox", { name: /Short URL to copy/ });
  await expect(manual).toBeFocused();
  const url = await open.getAttribute("href");
  expect(await manual.evaluate((field: HTMLInputElement) => field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0))).toBe(url);
  await capture(page, "clipboard-fallback.png");
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(manual).toBeVisible();
  await noOverflow(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(totals(page)).toHaveText(["1", "0", "0"]);
  await row.getByRole("button", { name: /View analytics/ }).click();
  const dialog = await checkAnalytics(page, url!.split("/").at(-1)!, 0);
  await dialog.getByRole("button", { name: "Close analytics" }).click();
  const missing = await page.goto(`${vite}/invalid-length?via=vite`);
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Short link not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Shortwave" }).click();
  await expect(totals(page)).toHaveText(["1", "0", "0"]);
});
