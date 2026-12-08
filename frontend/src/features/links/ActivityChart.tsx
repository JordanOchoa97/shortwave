import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LinkAnalytics } from "./api";
import { formatDay } from "./dates";

export default function ActivityChart({ days }: { days: LinkAnalytics["dailyClicks"] }) {
  return (
    <ResponsiveContainer width="100%" height={178} minWidth={0}>
      <BarChart accessibilityLayer data={days} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="date" tickFormatter={formatDay} interval="preserveStartEnd" minTickGap={8}
          axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--muted)" }} />
        <YAxis allowDecimals={false} domain={[0, (maximum: number) => Math.max(1, maximum)]}
          width={"auto"} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--muted)" }} />
        <Tooltip labelFormatter={(day) => `${day} UTC`} cursor={{ fill: "var(--primary-soft)" }} />
        <Bar dataKey="clickCount" name="Clicks" fill="var(--primary)" radius={[4, 4, 0, 0]}
          maxBarSize={36} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
