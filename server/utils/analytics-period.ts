import type { H3Event } from "h3";

export type AnalyticsPeriod = "day" | "week" | "month";

export type AnalyticsRange = {
  period: AnalyticsPeriod;
  offset: number;
  // Calendar dates in Malaysia time. `end` is exclusive.
  start: string;
  end: string;
  previousStart: string;
  // Chart granularity: hours for a single day, days for a week or month.
  bucket: "hour" | "day";
  step: "1 hour" | "1 day";
};

const timeZone = "Asia/Kuala_Lumpur";

// Raw events are kept for 90 days, so ranges further back than that would always be empty.
export const maxOffsets: Record<AnalyticsPeriod, number> = {
  day: 89,
  week: 12,
  month: 2,
};

function todayInMalaysia() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return new Date(Date.UTC(value("year"), value("month") - 1, value("day")));
}

function addDays(date: Date, days: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

function addMonths(date: Date, months: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

export function resolveAnalyticsRange(event: H3Event): AnalyticsRange {
  const query = getQuery(event);
  let period = String(query.period ?? "") as AnalyticsPeriod;

  // Older links used ?days=1|7|30; map them to the matching current period. With nothing set, show today.
  if (!(period in maxOffsets)) {
    const legacyDays = Number(query.days);
    period = legacyDays === 7 ? "week" : legacyDays === 30 ? "month" : "day";
  }

  const requestedOffset = Math.trunc(Number(query.offset ?? 0));
  const offset = Number.isFinite(requestedOffset)
    ? Math.min(Math.max(requestedOffset, 0), maxOffsets[period])
    : 0;

  const today = todayInMalaysia();
  let start: Date;
  let end: Date;
  let previousStart: Date;

  if (period === "day") {
    start = addDays(today, -offset);
    end = addDays(start, 1);
    previousStart = addDays(start, -1);
  } else if (period === "week") {
    // Weeks run Monday to Sunday.
    const mondayIndex = (today.getUTCDay() + 6) % 7;
    start = addDays(today, -mondayIndex - offset * 7);
    end = addDays(start, 7);
    previousStart = addDays(start, -7);
  } else {
    start = addMonths(today, -offset);
    end = addMonths(start, 1);
    previousStart = addMonths(start, -1);
  }

  return {
    period,
    offset,
    start: isoDate(start),
    end: isoDate(end),
    previousStart: isoDate(previousStart),
    bucket: period === "day" ? "hour" : "day",
    step: period === "day" ? "1 hour" : "1 day",
  };
}

// Percentage change against the previous period, or null when there is nothing to compare with.
export function percentChange(current: number, previous: number) {
  if (previous <= 0) return current > 0 ? null : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
