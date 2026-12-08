import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Dashboard } from "../src/Dashboard";
import { getAnalytics, type LinkAnalytics, type LinksResponse, type ShortLink } from "../src/features/links/api";
import { formatDate, formatDay, untilNextUtcDay } from "../src/features/links/dates";
import { validateDestination } from "../src/features/links/validation";

vi.mock("../src/features/links/ActivityChart", () => ({ default: () => null }));

const destination = "https://example.com/shortwave?ref=unit#links";
const link: ShortLink = {
  shortCode: "Wave01",
  shortUrl: "http://127.0.0.1:8787/Wave01",
  originalUrl: destination,
  createdAt: "2026-12-07T18:00:00Z",
  clickCount: 0,
};

function listing(...links: ShortLink[]): LinksResponse {
  const totalClicks = links.reduce((sum, item) => sum + item.clickCount, 0);
  return { links, summary: { totalLinks: links.length, totalClicks, clicksToday: totalClicks } };
}

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function apiError(code: string, message: string, status: number) {
  return reply({ error: { code, message } }, status);
}

function deferred() {
  let resolve!: (value: Response) => void;
  const response = new Promise<Response>((done) => { resolve = done; });
  return { response, resolve };
}

function mount(fetch: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}><Dashboard /></QueryClientProvider>);
}

const input = () => screen.getByRole("textbox", { name: "Destination URL" });
const submit = () => screen.getByRole("button", { name: "Shorten link" });

describe("link listing", () => {
  it("keeps counts unavailable while loading, then renders the intentional empty state", async () => {
    const pending = deferred();
    mount(vi.fn().mockReturnValue(pending.response));
    expect(screen.getByText("Loading links…")).toBeVisible();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    pending.resolve(reply(listing()));
    expect(await screen.findByText("No links yet")).toBeVisible();
    expect(screen.getAllByRole("definition").map((item) => item.textContent)).toEqual(["0", "0", "0"]);
  });

  it("renders real totals and accessible actions alongside every link", async () => {
    const data = listing({ ...link, clickCount: 5401 });
    mount(vi.fn().mockResolvedValue(reply({ ...data, summary: { ...data.summary, clicksToday: 19 } })));
    const table = await screen.findByRole("table", { name: "All links" });
    expect(within(table).getByText(destination)).toBeVisible();
    expect(within(table).getByText("Dec 7, 2026")).toBeVisible();
    expect(screen.getAllByRole("definition").map((item) => item.textContent)).toEqual(["1", "5,401", "19"]);
    expect(within(table).getByRole("button", { name: "Copy short link Wave01" })).toBeEnabled();
    expect(within(table).getByRole("button", { name: "View analytics for Wave01" })).toBeEnabled();
    const open = within(table).getByRole("link", { name: "Open short link Wave01 in a new tab" });
    expect(open).toHaveAttribute("href", link.shortUrl);
    expect(open).toHaveAttribute("target", "_blank");
    expect(open).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows a service failure separately from empty data and allows retrying", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(apiError("SERVICE_UNAVAILABLE", "Try again later.", 503))
      .mockResolvedValueOnce(reply(listing()));
    mount(fetch);
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again later.");
    expect(screen.queryByText("No links yet")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No links yet")).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("rejects a malformed success response", async () => {
    mount(vi.fn().mockResolvedValue(reply(listing({ ...link, shortUrl: "javascript:void(0)" }))));
    expect(await screen.findByRole("alert")).toHaveTextContent("unexpected response");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("keeps the table visible while refreshing on return and updates real totals", async () => {
    const pending = deferred();
    const fetch = vi.fn().mockResolvedValueOnce(reply(listing(link))).mockReturnValueOnce(pending.response);
    const focused = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    mount(fetch);
    await screen.findByRole("table");
    focused.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("focus")));
    expect(await screen.findByText("Refreshing…")).toBeVisible();
    expect(screen.getByRole("table")).toBeVisible();
    pending.resolve(reply(listing({ ...link, clickCount: 3 })));
    await waitFor(() => expect(screen.getAllByRole("definition")[1]).toHaveTextContent("3"));
  });

  it.each(["focus", "visibilitychange"])("refreshes persisted clicks on return with an older listing pending (%s first)", async (firstEvent) => {
    let persistedClicks = 0;
    const older = deferred();
    const fresh = deferred();
    const focused = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const staleListing = listing({ ...link, clickCount: persistedClicks });
    const fetch = vi.fn().mockResolvedValueOnce(reply(staleListing))
      .mockReturnValueOnce(older.response).mockReturnValue(fresh.response);
    mount(fetch);
    const table = await screen.findByRole("table");
    expect(within(table).getByText(/^0$/)).toBeVisible();

    focused.mockReturnValue(true);
    fireEvent.focus(window);
    expect(await screen.findByText("Refreshing…")).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(2);
    focused.mockReturnValue(false);
    fireEvent.blur(window);
    visibility.mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange", { bubbles: true }));
    persistedClicks = 1;
    focused.mockReturnValue(true);
    visibility.mockReturnValue("visible");
    const dispatch = (event: string) => {
      if (event === "focus") fireEvent.focus(window);
      else fireEvent(document, new Event("visibilitychange", { bubbles: true }));
    };
    dispatch(firstEvent);
    // This response deliberately arrives even if the request was cancelled.
    older.resolve(reply(staleListing));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    dispatch(firstEvent === "focus" ? "visibilitychange" : "focus");
    expect(within(table).getByText(/^0$/)).toBeVisible();
    fresh.resolve(reply(listing({ ...link, clickCount: persistedClicks })));
    await waitFor(() => expect(screen.getAllByRole("definition")[1]).toHaveTextContent(/^1$/));
    expect(within(table).getByText(/^1$/)).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe("creation", () => {
  it("displays the actual created URL, resets after success, and refetches persisted data", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(listing()))
      .mockResolvedValueOnce(reply(link, 201)).mockResolvedValueOnce(reply(listing(link)));
    mount(fetch);
    await screen.findByText("No links yet");
    await userEvent.type(input(), destination);
    await userEvent.click(submit());
    expect(await screen.findByText("Short link created")).toBeVisible();
    expect(input()).toHaveValue("");
    expect(within(await screen.findByRole("table")).getByText(link.shortUrl)).toBeVisible();
    expect(screen.getAllByRole("definition")[0]).toHaveTextContent("1");
    expect(fetch).toHaveBeenNthCalledWith(2, "/api/links", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: destination }),
    });
  });

  it("refreshes even if the initial listing is still in flight when creation succeeds", async () => {
    const initial = deferred();
    const fetch = vi.fn().mockReturnValueOnce(initial.response)
      .mockResolvedValueOnce(reply(link, 201)).mockResolvedValueOnce(reply(listing(link)));
    mount(fetch);
    await screen.findByText("Loading links…");
    await userEvent.type(input(), destination);
    await userEvent.click(submit());
    expect(await screen.findByText("Short link created")).toBeVisible();
    expect(await screen.findByRole("table")).toHaveTextContent(link.shortUrl);
    initial.resolve(reply(listing()));
    await waitFor(() => expect(screen.getAllByRole("definition")[0]).toHaveTextContent("1"));
  });

  it.each(["", "example.com", "ftp://example.com"])("validates %j accessibly without calling the API", async (value) => {
    const fetch = vi.fn().mockResolvedValue(reply(listing()));
    mount(fetch);
    await screen.findByText("No links yet");
    if (value) await userEvent.type(input(), value);
    await userEvent.click(submit());
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(input()).toHaveAttribute("aria-invalid", "true");
    expect(input()).toHaveAccessibleDescription(/Enter/);
    expect(input()).toHaveFocus();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("surfaces the backend URL error and preserves the entered destination", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(listing()))
      .mockResolvedValueOnce(apiError("INVALID_URL", "The destination is unsupported.", 400));
    mount(fetch);
    await screen.findByText("No links yet");
    await userEvent.type(input(), destination);
    await userEvent.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent("The destination is unsupported.");
    expect(input()).toHaveAccessibleDescription("The destination is unsupported.");
    expect(input()).toHaveValue(destination);
  });

  it("keeps the destination after a network failure and never retries the mutation automatically", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(listing())).mockRejectedValueOnce(new TypeError("offline"));
    mount(fetch);
    await screen.findByText("No links yet");
    await userEvent.type(input(), destination);
    await userEvent.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not connect");
    expect(input()).toHaveValue(destination);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("disables the pending button and ignores duplicate submissions", async () => {
    const pending = deferred();
    const fetch = vi.fn().mockResolvedValueOnce(reply(listing())).mockReturnValueOnce(pending.response)
      .mockResolvedValueOnce(reply(listing(link)));
    mount(fetch);
    await screen.findByText("No links yet");
    await userEvent.type(input(), destination);
    await userEvent.click(submit());
    expect(await screen.findByRole("button", { name: "Shortening…" })).toBeDisabled();
    const form = input().closest("form");
    if (!form) throw new Error("Expected the creation form");
    fireEvent.submit(form);
    expect(fetch).toHaveBeenCalledTimes(2);
    pending.resolve(reply(link, 201));
    expect(await screen.findByText("Short link created")).toBeVisible();
  });
});

describe("copying links", () => {
  it("copies the full short URL and announces success", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    mount(vi.fn().mockResolvedValue(reply(listing(link))));
    await user.click(await screen.findByRole("button", { name: "Copy short link Wave01" }));
    expect(write).toHaveBeenCalledWith(link.shortUrl);
    expect(await screen.findByText("Copied")).toBeVisible();
  });

  it("offers manual copying when the clipboard write rejects", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Clipboard denied"));
    mount(vi.fn().mockResolvedValue(reply(listing(link))));
    await user.click(await screen.findByRole("button", { name: "Copy short link Wave01" }));
    expect(await screen.findByText(/Select the short URL/)).toBeVisible();
    expect(screen.queryByText("Copied")).not.toBeInTheDocument();
    expect(screen.getByText(link.shortUrl)).toBeVisible();
    await user.tab();
    await user.tab();
    await user.tab();
    const manual = screen.getByRole<HTMLInputElement>("textbox", { name: "Short URL to copy for Wave01" });
    expect(manual).toHaveFocus();
    expect(manual).toHaveAttribute("readonly");
    expect(manual.value.slice(manual.selectionStart ?? 0, manual.selectionEnd ?? 0)).toBe(link.shortUrl);
  });
});

const analyticsPath = (code: string) => `/api/links/${code}/analytics`;

function analyticsFixture(code: string, today = 0, lifetime = today): LinkAnalytics {
  return {
    shortCode: code, totalClicks: lifetime, clicksToday: today, dailyAverage: today / 7, timezone: "UTC",
    dailyClicks: Array.from({ length: 7 }, (_, index) => ({ date: `2026-12-0${index + 1}`, clickCount: index === 6 ? today : 0 })),
  };
}

const analyticsButton = (code = link.shortCode) => screen.getByRole("button", { name: `View analytics for ${code}` });

describe("link analytics", () => {
  it("loads analytics on demand, announces errors, retries, and displays the seven UTC counts", async () => {
    const pending = deferred();
    const fetch = vi.fn().mockResolvedValueOnce(reply(listing(link))).mockReturnValueOnce(pending.response)
      .mockResolvedValueOnce(reply(analyticsFixture(link.shortCode, 9, 30)));
    mount(fetch);
    await screen.findByRole("table");
    expect(fetch).toHaveBeenCalledTimes(1);
    await userEvent.click(analyticsButton());
    const dialog = within(await screen.findByRole("dialog", { name: "Link analytics" }));
    expect(dialog.getByText(link.shortUrl)).toBeVisible();
    expect(dialog.getByRole("status")).toHaveTextContent("Loading analytics");
    expect(dialog.queryByRole("definition")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenLastCalledWith(analyticsPath(link.shortCode), expect.objectContaining({ signal: expect.any(AbortSignal) }));
    pending.resolve(apiError("SERVICE_UNAVAILABLE", "Try again later.", 503));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Try again later.");
    await userEvent.click(dialog.getByRole("button", { name: "Try again" }));
    const table = await dialog.findByRole("table", { name: "Daily click counts in UTC" });
    expect(within(table).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["0", "0", "0", "0", "0", "0", "9"]);
    expect(dialog.getAllByRole("definition").map((total) => total.textContent)).toEqual(["30", "9", "1.3"]);
  });

  it("distinguishes an unavailable link from a zero-activity window", async () => {
    mount(vi.fn().mockResolvedValueOnce(reply(listing(link)))
      .mockResolvedValueOnce(apiError("NOT_FOUND", "Short link not found.", 404)));
    await userEvent.click(await screen.findByRole("button", { name: /View analytics/ }));
    const dialog = within(screen.getByRole("dialog"));
    expect(await dialog.findByRole("alert")).toHaveTextContent("This link is unavailable.");
    expect(dialog.queryByText("No clicks in this period.")).not.toBeInTheDocument();
    expect(dialog.queryByRole("table")).not.toBeInTheDocument();
  });

  it("ignores the previous link's late response and refetches after reopening", async () => {
    const other = { ...link, shortCode: "Wave02", shortUrl: "http://127.0.0.1:8787/Wave02" };
    const pending = deferred();
    const fetch = vi.fn().mockResolvedValueOnce(reply(listing(link, other))).mockReturnValueOnce(pending.response)
      .mockResolvedValueOnce(reply(analyticsFixture(other.shortCode)))
      .mockResolvedValueOnce(reply(analyticsFixture(link.shortCode, 2)));
    mount(fetch);
    await userEvent.click(await screen.findByRole("button", { name: `View analytics for ${link.shortCode}` }));
    await screen.findByText("Loading analytics…");
    await userEvent.click(screen.getByRole("button", { name: "Close analytics" }));
    expect(analyticsButton()).toHaveFocus();
    await userEvent.click(analyticsButton(other.shortCode));
    const otherDialog = within(screen.getByRole("dialog"));
    expect(await otherDialog.findByText("No clicks in this period.")).toBeVisible();
    await act(async () => pending.resolve(reply(analyticsFixture(link.shortCode, 12))));
    expect(otherDialog.getByText(other.shortUrl)).toBeVisible();
    expect(otherDialog.getAllByRole("definition").map((value) => value.textContent)).toEqual(["0", "0", "0.0"]);
    await userEvent.click(otherDialog.getByRole("button", { name: "Close analytics" }));
    await userEvent.click(analyticsButton());
    await waitFor(() => expect(within(screen.getByRole("dialog")).getAllByRole("definition")[0]).toHaveTextContent("2"));
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("refreshes the open dialog on return and ignores an older analytics result", async () => {
    const focused = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const older = deferred();
    let reads = 0;
    const fetch = vi.fn((url: string) => {
      if (url === "/api/links") return Promise.resolve(reply(listing(link)));
      reads += 1;
      if (reads === 2) return older.response;
      return Promise.resolve(reply(analyticsFixture(link.shortCode, reads >= 3 ? 1 : 0)));
    });
    mount(fetch);
    await userEvent.click(await screen.findByRole("button", { name: /View analytics/ }));
    const dialog = within(screen.getByRole("dialog"));
    await dialog.findByText("No clicks in this period.");
    const returnToDashboard = () => {
      focused.mockReturnValue(false);
      fireEvent.blur(window);
      focused.mockReturnValue(true);
      fireEvent.focus(window);
    };
    returnToDashboard();
    expect(await dialog.findByText("Refreshing analytics…")).toBeVisible();
    expect(dialog.getByText("No clicks in this period.")).toBeVisible();
    returnToDashboard();
    await waitFor(() => expect(dialog.getAllByRole("definition")[1]).toHaveTextContent(/^1$/));
    await act(async () => older.resolve(reply(analyticsFixture(link.shortCode))));
    expect(dialog.getAllByRole("definition")[1]).toHaveTextContent(/^1$/);
    expect(reads).toBe(3);
  });

  it.each([
    { shortCode: "Other1" }, { shortCode: "invalid code" }, { timezone: "local" },
    { totalClicks: -1 }, { totalClicks: 2 ** 53 }, { clicksToday: 2 }, { dailyAverage: -1 }, { dailyAverage: 0.3 },
    { dailyClicks: analyticsFixture(link.shortCode).dailyClicks.slice(1) },
    { dailyClicks: [...analyticsFixture(link.shortCode).dailyClicks].reverse() },
    { dailyClicks: analyticsFixture(link.shortCode).dailyClicks.map((day, index) => index === 5 ? { ...day, date: "2026-02-30" } : day) },
  ])("rejects invalid analytics payload %j", async (override) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ ...analyticsFixture(link.shortCode), ...override })));
    await expect(getAnalytics(link.shortCode, new AbortController().signal)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});

describe("UTC display and rollover", () => {
  it.each(["2026-12-07T23:01:00-01:00", "2026-12-08T00:01:00Z", "2026-12-08T14:01:00+14:00"])(
    "formats %s as December 8 in UTC", (timestamp) => {
      expect(formatDate(timestamp)).toBe("Dec 8, 2026");
      expect(formatDay("2026-12-08")).toBe("Dec 8");
    },
  );

  it("refreshes once at UTC midnight while the dashboard stays open", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T23:59:59.980Z"));
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(reply(listing())));
    const dashboard = mount(fetch);
    try {
      expect(untilNextUtcDay(Date.now())).toBe(20);
      await act(async () => vi.advanceTimersByTimeAsync(19));
      expect(fetch).toHaveBeenCalledTimes(1);
      await act(async () => vi.advanceTimersByTimeAsync(2));
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      dashboard.unmount();
      vi.useRealTimers();
    }
  });
});

describe("destination policy", () => {
  it.each([
    "https://xn--bcher-kva.example/a%20b?item=1#part",
    "http://[2001:db8::1]:8000/",
    "https://example.com/long/path",
  ])("accepts %s without normalization", (url) => expect(validateDestination(url)).toBeUndefined());
  it.each(["https://example.com/%0a", "http://127.1", "https://user@example.com", "https://example.com\\anything", "https://example.com/ "])(
    "rejects unsupported representation %s", (url) => expect(validateDestination(url)).toBeDefined(),
  );
});
