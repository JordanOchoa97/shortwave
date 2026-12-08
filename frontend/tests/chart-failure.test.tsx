import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Dashboard } from "../src/Dashboard";

vi.mock("../src/features/links/ActivityChart", () => ({
  default() { throw new Error("Chart rendering failed"); },
}));

it("keeps valid analytics and the dashboard usable when chart rendering throws", async () => {
  const shortCode = "chart1";
  const link = {
    shortCode, shortUrl: "http://127.0.0.1:8787/chart1", originalUrl: "https://example.com/",
    clickCount: 2, createdAt: "2026-12-01T00:00:00Z",
  };
  vi.stubGlobal("fetch", vi.fn((path: string) => Promise.resolve(Response.json(path.endsWith("/analytics")
    ? {
      shortCode, totalClicks: 2, clicksToday: 1, dailyAverage: 2 / 7, timezone: "UTC",
      dailyClicks: Array.from({ length: 7 }, (_, index) => ({
        date: `2026-12-0${index + 1}`, clickCount: index >= 5 ? 1 : 0,
      })),
    }
    : { links: [link], summary: { totalLinks: 1, totalClicks: 2, clicksToday: 1 } }))));
  // React logs the intentionally caught render error in its development build.
  vi.spyOn(console, "error").mockImplementation(() => {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><Dashboard /></QueryClientProvider>);

  const action = await screen.findByRole("button", { name: "View analytics for chart1" });
  await userEvent.click(action);
  const dialog = within(await screen.findByRole("dialog", { name: "Link analytics" }));
  expect(await dialog.findByText(/Chart unavailable/)).toBeVisible();
  expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
  expect(dialog.getAllByRole("definition").map((item) => item.textContent)).toEqual(["2", "1", "0.3"]);
  const daily = dialog.getByRole("table", { name: "Daily click counts in UTC" });
  expect(within(daily).getAllByRole("cell").map((item) => item.textContent)).toEqual(["0", "0", "0", "0", "0", "1", "1"]);
  await userEvent.click(dialog.getByRole("button", { name: "Close analytics" }));
  expect(action).toHaveFocus();
  expect(screen.getByRole("textbox", { name: "Destination URL" })).toBeEnabled();
});
