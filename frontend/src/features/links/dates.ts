export const DAY_MS = 86_400_000;

const dateFormat = new Intl.DateTimeFormat("en", {
  timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
});
const dayFormat = new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short", day: "numeric" });

export const formatDate = (timestamp: string) => dateFormat.format(new Date(timestamp));
export const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

export function calendarTime(day: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
  const instant = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(+instant) && instant.toISOString().slice(0, 10) === day ? +instant : NaN;
}

export const untilNextUtcDay = (ms: number) => DAY_MS - (ms % DAY_MS);
