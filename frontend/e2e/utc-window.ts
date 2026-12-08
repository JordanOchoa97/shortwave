export function utcDay(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

// Browser operations are bounded by the test timeout and can span at most one UTC midnight.
export function utcDaysBetween(start: number, end: number): string[] {
  return [...new Set([utcDay(start), utcDay(end)])];
}

export function expectedUtcWindow(today: string, counts: Readonly<Record<string, number>>) {
  const last = Date.parse(`${today}T00:00:00Z`);
  const dailyClicks = Array.from({ length: 7 }, (_, index) => {
    const date = utcDay(last - (6 - index) * 86_400_000);
    return { date, clickCount: counts[date] ?? 0 };
  });
  return {
    dailyClicks,
    clicksToday: counts[today] ?? 0,
    dailyAverage: dailyClicks.reduce((sum, day) => sum + day.clickCount, 0) / 7,
  };
}
