import { computed } from "vue";

export type AnalyticsPeriod = "day" | "week" | "month";

export type AnalyticsRange = {
  period: AnalyticsPeriod;
  offset: number;
  start: string;
  end: string;
  previousStart: string;
  bucket: "hour" | "day";
};

export type AnalyticsBucket = {
  start: string;
  future: boolean;
  pageViews: number;
};

const timeZone = "Asia/Kuala_Lumpur";
const periods: AnalyticsPeriod[] = ["day", "week", "month"];

// Matches the server: raw events are kept for 90 days.
export const analyticsMaxOffsets: Record<AnalyticsPeriod, number> = { day: 89, week: 12, month: 2 };

// Dates arrive as plain calendar dates; noon UTC keeps them on the same day in every format below.
const asDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`);
const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-MY", { timeZone: "UTC", ...options });
const weekdayDate = format({ weekday: "short", day: "numeric", month: "short" });
const longDay = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dayMonth = format({ day: "numeric", month: "short" });
const dayMonthYear = format({ day: "numeric", month: "short", year: "numeric" });
const monthYear = format({ month: "long", year: "numeric" });
const monthName = format({ month: "long" });
const weekdayShort = format({ weekday: "short" });

function todayInMalaysia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

// The selected period lives in the page URL, so "View details" and a refresh keep the same view.
export function useAnalyticsPeriod() {
  const route = useRoute();
  const router = useRouter();

  const period = computed<AnalyticsPeriod>(() => {
    const value = String(route.query.period ?? "");
    return periods.includes(value as AnalyticsPeriod) ? (value as AnalyticsPeriod) : "day";
  });

  const offset = computed(() => {
    const value = Math.trunc(Number(route.query.offset ?? 0));
    return Number.isFinite(value) ? Math.min(Math.max(value, 0), analyticsMaxOffsets[period.value]) : 0;
  });

  const query = computed(() => ({ period: period.value, offset: offset.value }));

  function select(nextPeriod: AnalyticsPeriod, nextOffset = 0) {
    const clamped = Math.min(Math.max(nextOffset, 0), analyticsMaxOffsets[nextPeriod]);
    router.replace({ query: { ...route.query, period: nextPeriod, offset: String(clamped) } });
  }

  // Short names for the quick picks: Today / Yesterday / Tue 25 Nov, and so on.
  function quickLabel(targetPeriod: AnalyticsPeriod, targetOffset: number) {
    if (targetPeriod === "day") {
      if (targetOffset === 0) return "Today";
      if (targetOffset === 1) return "Yesterday";
      const date = asDate(todayInMalaysia());
      date.setUTCDate(date.getUTCDate() - targetOffset);
      return weekdayDate.format(date);
    }
    if (targetPeriod === "week") {
      if (targetOffset === 0) return "This week";
      if (targetOffset === 1) return "Last week";
      return `${targetOffset} weeks ago`;
    }
    if (targetOffset === 0) return "This month";
    if (targetOffset === 1) return "Last month";
    const date = asDate(todayInMalaysia());
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - targetOffset);
    return monthName.format(date);
  }

  return { period, offset, query, select, quickLabel };
}

// Full description of a range, e.g. "Thursday, 27 November 2026" or "24 – 30 Nov 2026".
export function describeRange(range?: AnalyticsRange) {
  if (!range) return "Loading reporting dates…";
  const start = asDate(range.start);
  if (range.period === "day") return longDay.format(start);
  if (range.period === "month") return monthYear.format(start);
  const last = asDate(range.end);
  last.setUTCDate(last.getUTCDate() - 1);
  return `${dayMonth.format(start)} – ${dayMonthYear.format(last)}`;
}

// Word used in sentences such as "Compared with yesterday".
export function previousLabel(range?: AnalyticsRange) {
  if (!range) return "previous period";
  if (range.period === "day") return range.offset === 0 ? "yesterday" : "the day before";
  if (range.period === "week") return range.offset === 0 ? "last week" : "the week before";
  return range.offset === 0 ? "last month" : "the month before";
}

// Axis label for a chart bar. Busy charts only label every few bars so the text stays readable.
export function bucketLabel(bucket: AnalyticsBucket, range: AnalyticsRange | undefined, compact = false) {
  if (!range) return "";
  if (range.bucket === "hour") {
    const hour = Number(bucket.start.slice(11, 13));
    if (compact && hour % 3 !== 0) return "";
    const suffix = hour < 12 ? "am" : "pm";
    return `${hour % 12 || 12}${suffix}`;
  }
  const date = asDate(bucket.start);
  if (range.period === "week") return compact ? weekdayShort.format(date) : weekdayDate.format(date);
  const day = date.getUTCDate();
  if (compact && day !== 1 && day % 5 !== 0) return "";
  return String(day);
}

// Tooltip text for a bar, e.g. "Thu 27 Nov, 2pm: 14 page views".
export function bucketTitle(bucket: AnalyticsBucket, range?: AnalyticsRange) {
  const date = weekdayDate.format(asDate(bucket.start));
  const when = range?.bucket === "hour" ? `${date}, ${bucketLabel(bucket, range)}` : date;
  if (bucket.future) return `${when}: not yet`;
  return `${when}: ${bucket.pageViews} page ${bucket.pageViews === 1 ? "view" : "views"}`;
}

// "+12%", "−5%", "New" or "" for display next to a total.
export function formatChange(change: number | null | undefined) {
  if (change === null) return "New";
  if (change === undefined || change === 0) return "";
  return `${change > 0 ? "+" : "−"}${Math.abs(change)}%`;
}
