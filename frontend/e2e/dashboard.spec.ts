import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { LinkAnalytics, LinksResponse, ShortLink } from "../src/features/links/api";
import { expectedUtcWindow, utcDaysBetween } from "./utc-window";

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

async function expectTotals(page: Page, links: number, clickDays: string[], readStarted = Date.now()) {
  await expect.poll(async () => {
    const [totalLinks, totalClicks, clicksToday] = await totals(page).allTextContents();
    const todayOptions = utcDaysBetween(readStarted, Date.now());
    const allowed = todayOptions.flatMap((day) => clickDays.map((click) => String(Number(day === click))));
    return [totalLinks, totalClicks, (clickDays.length ? allowed : ["0"]).includes(clicksToday)];
  }).toEqual([String(links), clickDays.length ? "1" : "0", true]);
}

async function checkAnalytics(page: Page, code: string, activate: () => Promise<void>, clickDays: string[] = [], chartAvailable = true) {
  const started = Date.now();
  const [response] = await Promise.all([
    page.waitForResponse((reply) => new URL(reply.url()).pathname === `/api/links/${code}/analytics` && reply.request().method() === "GET"),
    activate(),
  ]);
  expect(response.status()).toBe(200);
  const result: LinkAnalytics = await response.json();
  const today = result.dailyClicks.at(-1)?.date;
  expect(utcDaysBetween(started, Date.now())).toContain(today);
  const recorded = result.dailyClicks.find((day) => day.clickCount > 0)?.date;
  if (clickDays.length) expect(clickDays).toContain(recorded);
  else expect(recorded).toBeUndefined();
  const counts = recorded ? { [recorded]: 1 } : {};
  const window = expectedUtcWindow(today!, counts);
  expect(result).toEqual({ shortCode: code, totalClicks: clickDays.length ? 1 : 0, timezone: "UTC", ...window });

  const dialog = page.getByRole("dialog", { name: "Link analytics" });
  await expect(dialog).toContainText(code);
  const data = dialog.getByRole("table", { name: "Daily click counts in UTC" });
  await expect(data).toBeVisible();
  // The UTC timer may update the dialog after the captured API reply and before the DOM is read.
  await expect.poll(async () => {
    const rendered = await dialog.evaluate((modal) => ({
      values: Array.from(modal.querySelectorAll("dd"), (value) => value.textContent),
      days: Array.from(modal.querySelectorAll("tbody tr"), (row) => ({
        date: row.querySelector("time")?.dateTime,
        count: row.querySelector("td")?.textContent,
      })),
    }));
    return utcDaysBetween(started, Date.now()).some((day) => {
      const visible = expectedUtcWindow(day, counts);
      const [lifetime, clicksToday, average] = rendered.values;
      return lifetime === String(result.totalClicks) && clicksToday === String(visible.clicksToday)
        && average === visible.dailyAverage.toFixed(1) && rendered.days.length === 7
        && visible.dailyClicks.every(({ date, clickCount }, index) => (
          rendered.days[index].date === date && rendered.days[index].count === String(clickCount)
        ));
    });
  }).toBe(true);
  if (chartAvailable) await expect(dialog.locator(".recharts-surface")).toBeVisible();
  return { dialog, recorded };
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
  const { dialog: emptyDialog } = await checkAnalytics(page, link.shortCode, () => page.keyboard.press("Enter"));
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
  const redirectStarted = Date.now();
  const [popup, redirect] = await Promise.all([
    page.waitForEvent("popup"),
    context.waitForEvent("response", (response) => response.url() === link.shortUrl && response.status() === 302),
    row.getByRole("link", { name: `Open short link ${link.shortCode} in a new tab` }).click(),
  ]);
  const redirectDays = utcDaysBetween(redirectStarted, Date.now());
  expect(redirect.headers().location).toBe(localDestination);
  await expect(popup.getByRole("heading", { name: "Fixture destination" })).toBeVisible();
  const popupSession = await context.newCDPSession(popup);
  await popupSession.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  await popup.bringToFront();
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false);
  const refresh = page.waitForResponse((response) => response.request().method() === "GET"
    && new URL(response.url()).pathname === "/api/links" && response.ok());
  const refreshStarted = Date.now();
  await popup.close();
  await page.bringToFront();
  const refreshed: LinksResponse = await (await refresh).json();
  const refreshDays = utcDaysBetween(refreshStarted, Date.now());
  expect(refreshed.summary.totalLinks).toBe(1);
  expect(refreshed.summary.totalClicks).toBe(1);
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
  await expectTotals(page, 1, redirectDays, refreshStarted);
  await capture(page, "desktop-populated.png");
  const { dialog: populatedDialog, recorded } = await checkAnalytics(page, link.shortCode, () => analyticsButton.click(), redirectDays);
  const clickDays = [recorded!];
  expect(refreshDays.map((day) => Number(day === recorded))).toContain(refreshed.summary.clicksToday);
  await capture(page, "desktop-analytics-populated.png");
  await checkAccessibility(page);
  await populatedDialog.getByRole("button", { name: "Close analytics" }).click();

  await input.fill("https://example.com/trailing-space ");
  await page.getByRole("button", { name: "Shorten link" }).click();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveValue("https://example.com/trailing-space ");
  await expect(page.getByRole("alert")).toContainText("Remove spaces");
  await expect(page.getByText("Short link created")).not.toBeVisible();
  await expectTotals(page, 1, clickDays);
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
  const backStarted = Date.now();
  await Promise.all([page.waitForURL("/"), page.keyboard.press("Enter")]);
  await expectTotals(page, 1, clickDays, backStarted);
  const reloadStarted = Date.now();
  await page.reload();
  await expect(page.getByRole("table")).toContainText(link.shortUrl);
  await expectTotals(page, 1, clickDays, reloadStarted);
  const reloaded = await checkAnalytics(page, link.shortCode, () => analyticsButton.click(), clickDays);
  await reloaded.dialog.getByRole("button", { name: "Close analytics" }).click();

  const anotherDestination = `${fixture}/another-link`;
  await input.fill(anotherDestination);
  const [anotherResponse] = await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/links"),
    page.getByRole("button", { name: "Shorten link" }).click(),
  ]);
  const another: ShortLink = await anotherResponse.json();
  const otherRow = page.getByRole("table").getByRole("row").filter({ hasText: another.shortUrl });
  const otherCopy = otherRow.getByRole("button", { name: `Copy short link ${another.shortCode}` });
  await expect(otherCopy).toBeVisible();
  const beforeCopy = await otherCopy.boundingBox();
  const neighborBefore = await row.boundingBox();
  await otherCopy.click();
  const copied = otherRow.getByRole("status");
  await expect(copied).toHaveText("Copied");
  expect(await otherCopy.boundingBox()).toEqual(beforeCopy);
  expect(await row.boundingBox()).toEqual(neighborBefore);
  const feedback = (await copied.boundingBox())!;
  const bounds = (await otherRow.boundingBox())!;
  const header = (await page.getByRole("columnheader", { name: "Actions" }).boundingBox())!;
  expect(feedback.y).toBeGreaterThanOrEqual(Math.max(bounds.y, header.y + header.height));
  expect(feedback.y + feedback.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  await capture(page, "desktop-copy-feedback.png");
  const other = await checkAnalytics(page, another.shortCode, () => otherRow.getByRole("button", { name: `View analytics for ${another.shortCode}` }).click());
  await other.dialog.getByRole("button", { name: "Close analytics" }).click();

  const mobile = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, reducedMotion: "reduce",
  });
  try {
    const mobilePage = await mobile.newPage();
    const mobileStarted = Date.now();
    await mobilePage.goto("/");
    await expectTotals(mobilePage, 2, clickDays, mobileStarted);
    await expect(mobilePage.getByRole("table")).toContainText(localDestination);
    const copy = mobilePage.getByRole("button", { name: `Copy short link ${link.shortCode}` });
    expect((await copy.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await noOverflow(mobilePage);
    await capture(mobilePage, "mobile-populated.png");
    await checkAccessibility(mobilePage);
    const { dialog: mobileDialog } = await checkAnalytics(mobilePage, link.shortCode,
      () => mobilePage.getByRole("button", { name: `View analytics for ${link.shortCode}` }).click(), clickDays);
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
  const longOrigin = `https://${"long-public-origin-label.".repeat(8)}example.test:8443`;
  const links: ShortLink[] = Array.from({ length: 32 }, (_, index) => {
    const shortCode = `ui${index.toString().padStart(4, "0")}`;
    return {
      shortCode, shortUrl: `${index === 0 ? longOrigin : baseURL}/${shortCode}`, originalUrl: index === 0 ? long : destination,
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
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new DOMException("Denied")) } });
  });
  await page.getByRole("button", { name: "Copy short link ui0000" }).click();
  const manual = page.getByRole("textbox", { name: "Short URL to copy for ui0000" });
  for (let index = 0; index < 3; index += 1) await page.keyboard.press("Tab");
  await expect(manual).toBeFocused();
  expect(await manual.evaluate((field: HTMLInputElement) => field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0)))
    .toBe(`${longOrigin}/ui0000`);
  await noOverflow(page);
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
  const fallback = page.getByRole("row").filter({ has: page.getByRole("textbox", { name: /Short URL to copy/ }) });
  await expect(fallback.getByRole("status")).toContainText("Select the short URL");
  for (let index = 0; index < 3; index += 1) await page.keyboard.press("Tab");
  const manual = fallback.getByRole("textbox", { name: /Short URL to copy/ });
  await expect(manual).toBeFocused();
  expect((await manual.boundingBox())?.width).toBeGreaterThan(480);
  const url = await open.getAttribute("href");
  expect(await manual.evaluate((field: HTMLInputElement) => field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0))).toBe(url);
  await capture(page, "clipboard-fallback.png");
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(manual).toBeVisible();
  await noOverflow(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(totals(page)).toHaveText(["1", "0", "0"]);
  const { dialog } = await checkAnalytics(page, url!.split("/").at(-1)!, () => row.getByRole("button", { name: /View analytics/ }).click());
  await dialog.getByRole("button", { name: "Close analytics" }).click();
  const missing = await page.goto(`${vite}/invalid-length?via=vite`);
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Short link not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Shortwave" }).click();
  await expect(totals(page)).toHaveText(["1", "0", "0"]);
});

test("a failed chart import leaves real analytics and the dashboard usable", async ({ page }) => {
  const created = await page.request.post("/api/links", { data: { url: destination } });
  expect(created.status()).toBe(201);
  const link: ShortLink = await created.json();
  const started = Date.now();
  const redirect = await page.request.get(link.shortUrl, { maxRedirects: 0 });
  expect(redirect.status()).toBe(302);
  const readDays = utcDaysBetween(started, Date.now());
  await page.route(/\/assets\/ActivityChart-[^/]+\.js$/, (route) => route.abort("failed"));

  await page.goto("/");
  const opener = page.getByRole("button", { name: `View analytics for ${link.shortCode}` });
  const { dialog } = await checkAnalytics(page, link.shortCode, () => opener.click(), readDays, false);
  await expect(dialog.getByRole("status")).toHaveText(/Chart unavailable.*Reload this page/);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await checkAccessibility(page);
  await capture(page, "chart-unavailable.png");
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Destination URL" })).toBeEnabled();
});
