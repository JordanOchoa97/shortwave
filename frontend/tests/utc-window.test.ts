import { expect, it } from "vitest";
import { expectedUtcWindow, utcDaysBetween } from "../e2e/utc-window";

it("keeps a pre-midnight click in its actual UTC bucket after New Year", () => {
  const before = Date.parse("2026-12-31T23:59:59.999Z");
  const after = Date.parse("2027-01-01T00:00:00.001Z");
  expect(utcDaysBetween(before, after)).toEqual(["2026-12-31", "2027-01-01"]);
  const counts = { "2026-12-24": 12, "2026-12-31": 1 };
  expect(expectedUtcWindow("2026-12-31", counts).clicksToday).toBe(1);
  expect(expectedUtcWindow("2027-01-01", counts)).toEqual({
    dailyClicks: [
      { date: "2026-12-26", clickCount: 0 }, { date: "2026-12-27", clickCount: 0 },
      { date: "2026-12-28", clickCount: 0 }, { date: "2026-12-29", clickCount: 0 },
      { date: "2026-12-30", clickCount: 0 }, { date: "2026-12-31", clickCount: 1 },
      { date: "2027-01-01", clickCount: 0 },
    ],
    clicksToday: 0,
    dailyAverage: 1 / 7,
  });
});
