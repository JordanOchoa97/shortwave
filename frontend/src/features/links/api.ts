import { calendarTime, DAY_MS } from "./dates";

export type ShortLink = {
  shortCode: string;
  shortUrl: string;
  originalUrl: string;
  clickCount: number;
  createdAt: string;
};

export type LinksResponse = {
  links: ShortLink[];
  summary: { totalLinks: number; totalClicks: number; clicksToday: number };
};

type DailyCount = { date: string; clickCount: number };

export type LinkAnalytics = {
  shortCode: string;
  totalClicks: number;
  clicksToday: number;
  dailyAverage: number;
  timezone: "UTC";
  dailyClicks: DailyCount[];
};

type ApiErrorBody = { error: { code: string; message: string } };
const codePattern = /^[A-Za-z0-9]{6}$/;
const invalidResponse = "Shortwave returned an unexpected response. Try again.";

export class ApiError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function webUrl(value: unknown): URL | undefined {
  if (typeof value !== "string" || !URL.canParse(value)) return;
  const url = new URL(value);
  if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return url;
}

function isLink(value: unknown): value is ShortLink {
  if (!record(value) || typeof value.shortCode !== "string" || !codePattern.test(value.shortCode)) return false;
  const short = webUrl(value.shortUrl);
  return Boolean(
    short && short.pathname === `/${value.shortCode}` && !short.search && !short.hash
    && webUrl(value.originalUrl) && count(value.clickCount)
    && typeof value.createdAt === "string" && value.createdAt.endsWith("Z") && Number.isFinite(Date.parse(value.createdAt)),
  );
}

function isListing(value: unknown): value is LinksResponse {
  if (!record(value) || !Array.isArray(value.links) || !value.links.every(isLink) || !record(value.summary)) return false;
  const { totalLinks, totalClicks, clicksToday } = value.summary;
  return count(totalLinks) && count(totalClicks) && count(clicksToday) && clicksToday <= totalClicks
    && totalLinks === value.links.length && totalClicks === value.links.reduce((sum, link) => sum + link.clickCount, 0);
}

function isDailyCount(value: unknown): value is DailyCount {
  return record(value) && typeof value.date === "string" && Number.isFinite(calendarTime(value.date)) && count(value.clickCount);
}

function isAnalytics(value: unknown, code: string): value is LinkAnalytics {
  if (!record(value) || value.shortCode !== code || !codePattern.test(code) || value.timezone !== "UTC"
      || !count(value.totalClicks) || !count(value.clicksToday) || typeof value.dailyAverage !== "number"
      || !Number.isFinite(value.dailyAverage) || value.dailyAverage < 0
      || !Array.isArray(value.dailyClicks) || value.dailyClicks.length !== 7 || !value.dailyClicks.every(isDailyCount)) return false;
  const days = value.dailyClicks;
  const start = calendarTime(days[0].date);
  const total = days.reduce((sum, day) => sum + day.clickCount, 0);
  return days.every((day, index) => calendarTime(day.date) === start + index * DAY_MS)
    && total <= value.totalClicks && value.clicksToday === days[6].clickCount && value.dailyAverage === total / 7;
}

function isApiError(value: unknown): value is ApiErrorBody {
  return record(value) && record(value.error)
    && typeof value.error.code === "string" && typeof value.error.message === "string" && value.error.message.length > 0;
}

async function request(path: string, options: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError("NETWORK_ERROR", "Could not connect to Shortwave. Check your connection and try again.");
  }
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    if (isApiError(data)) throw new ApiError(data.error.code, data.error.message);
    throw new ApiError("REQUEST_FAILED", "Shortwave could not complete the request. Try again.");
  }
  return data;
}

export async function getLinks(signal: AbortSignal): Promise<LinksResponse> {
  const data = await request("/api/links", { signal });
  if (!isListing(data)) throw new ApiError("INVALID_RESPONSE", invalidResponse);
  return data;
}

export async function getAnalytics(code: string, signal: AbortSignal): Promise<LinkAnalytics> {
  const data = await request(`/api/links/${encodeURIComponent(code)}/analytics`, { signal });
  if (!isAnalytics(data, code)) throw new ApiError("INVALID_RESPONSE", invalidResponse);
  return data;
}

export async function createLink(url: string): Promise<ShortLink> {
  const data = await request("/api/links", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!isLink(data)) {
    throw new ApiError("INVALID_RESPONSE", "Shortwave returned an unexpected response. Refresh the list before trying again.");
  }
  return data;
}
