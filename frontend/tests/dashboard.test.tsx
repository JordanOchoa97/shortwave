import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Dashboard } from "../src/Dashboard";
import type { LinksResponse, ShortLink } from "../src/features/links/api";
import { validateDestination } from "../src/features/links/validation";

const destination = "https://example.com/shortwave?ref=unit#links";
const link: ShortLink = {
  shortCode: "Wave01",
  shortUrl: "http://127.0.0.1:8787/Wave01",
  originalUrl: destination,
  createdAt: "2026-12-07T18:00:00Z",
  clickCount: 0,
};

function listing(...links: ShortLink[]): LinksResponse {
  return { links, summary: { totalLinks: links.length, totalClicks: links.reduce((sum, item) => sum + item.clickCount, 0) } };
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
    expect(screen.getAllByRole("definition").map((item) => item.textContent)).toEqual(["0", "0"]);
  });

  it("renders real totals and accessible actions alongside every link", async () => {
    mount(vi.fn().mockResolvedValue(reply(listing({ ...link, clickCount: 5401 }))));
    const table = await screen.findByRole("table", { name: "All links" });
    expect(within(table).getByText(destination)).toBeVisible();
    expect(within(table).getByText("Dec 7, 2026")).toBeVisible();
    expect(screen.getAllByRole("definition").map((item) => item.textContent)).toEqual(["1", "5,401"]);
    expect(within(table).getByRole("button", { name: "Copy short link Wave01" })).toBeEnabled();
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
    mount(vi.fn().mockResolvedValue(reply({ links: [{ ...link, shortUrl: "javascript:void(0)" }], summary: { totalLinks: 1, totalClicks: 0 } })));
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
