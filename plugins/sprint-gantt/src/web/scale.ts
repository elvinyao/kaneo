import { dayFromYmd, partsOf } from "../shared/day.js";
import type { Calendar } from "./calendar.js";

export type ViewScale = "day" | "week" | "month" | "quarter";

const monday = (day: number) => day - ((partsOf(day).weekday + 6) % 7);
const firstOfMonth = (day: number, add = 0) => {
  const p = partsOf(day);
  const months = p.year * 12 + (p.month - 1) + add;
  const ymd = `${Math.floor(months / 12)}-${String((months % 12) + 1).padStart(2, "0")}-01`;
  return dayFromYmd(ymd);
};

// Width of one day at each scale; the timeline scrolls sideways.
export const PX_PER_DAY: Record<ViewScale, number> = {
  day: 28,
  week: 10,
  month: 3.5,
  quarter: 1.4,
};

// The days the timeline covers: from four months back to eight ahead, and
// further to take in every bar and Sprint. Whole months, from a Monday.
export function rangeFor(
  today: number,
  spans: { start: number; end: number }[],
) {
  const first = Math.min(today - 120, ...spans.map((s) => s.start - 14));
  const last = Math.max(today + 240, ...spans.map((s) => s.end + 30));
  return { from: monday(firstOfMonth(first)), to: firstOfMonth(last, 1) };
}

export type Scale = {
  days: number[];
  pxPerDay: number;
  width: number;
  x(day: number): number;
  // The shown day under a point; the nearest one past either end.
  dayAt(x: number): number;
  // `day` moved by the same number of shown columns as `fromX` to `toX`.
  // Keeping zero-column moves verbatim preserves a start on a hidden day.
  shift(day: number, fromX: number, toX: number): number;
  // Whether some days are left out (drawn as a dashed line).
  hides: boolean;
};

export function buildScale(
  range: { from: number; to: number },
  calendar: Calendar,
  hide: boolean,
  pxPerDay: number,
): Scale {
  const days: number[] = [];
  for (let d = range.from; d < range.to; d++) {
    if (!(hide && calendar.isHidden(d))) days.push(d);
  }
  // A hidden day sits where the next shown day starts.
  const indexOf = (day: number) => {
    const index = days.findIndex((d) => d >= day);
    return index === -1 ? days.length : index;
  };
  const clamp = (index: number) =>
    Math.min(Math.max(index, 0), days.length - 1);
  const colAt = (x: number) => clamp(Math.floor(x / pxPerDay));
  return {
    days,
    pxPerDay,
    width: days.length * pxPerDay,
    x: (day) => indexOf(day) * pxPerDay,
    // With every day hidden (a holiday list covering the whole range), the
    // range's first day still gives a date.
    dayAt: (x) => days[colAt(x)] ?? range.from,
    shift(day, fromX, toX) {
      const by = colAt(toX) - colAt(fromX);
      return by === 0 ? day : (days[clamp(indexOf(day) + by)] as number);
    },
    hides: days.length < range.to - range.from,
  };
}

export type Tick = { x: number; width: number; label: string; day: number };

function group(
  scale: Scale,
  key: (day: number) => number,
  label: (day: number) => string,
) {
  const ticks: Tick[] = [];
  let previous: number | null = null;
  scale.days.forEach((day, i) => {
    const k = key(day);
    if (k !== previous) {
      ticks.push({ x: i * scale.pxPerDay, width: 0, label: label(day), day });
      previous = k;
    }
  });
  const end = scale.days.length * scale.pxPerDay;
  ticks.forEach((t, i) => {
    t.width = (ticks[i + 1]?.x ?? end) - t.x;
  });
  return ticks;
}

const monthKey = (d: number) => partsOf(d).year * 12 + partsOf(d).month;
const quarterOf = (d: number) => Math.floor((partsOf(d).month - 1) / 3) + 1;

// Two header rows: a coarse one on top and the grid columns below.
export function headerTicks(scale: Scale, view: ViewScale) {
  switch (view) {
    case "day":
      return {
        top: group(
          scale,
          monthKey,
          (d) => `${partsOf(d).year}/${partsOf(d).month}`,
        ),
        bottom: group(
          scale,
          (d) => d,
          (d) => String(partsOf(d).date),
        ),
      };
    case "week":
      return {
        top: group(
          scale,
          monthKey,
          (d) => `${partsOf(d).year}/${partsOf(d).month}`,
        ),
        bottom: group(
          scale,
          monday,
          (d) => `${partsOf(d).month}/${partsOf(d).date}`,
        ),
      };
    case "month":
      return {
        top: group(
          scale,
          (d) => partsOf(d).year,
          (d) => String(partsOf(d).year),
        ),
        bottom: group(scale, monthKey, (d) => String(partsOf(d).month)),
      };
    case "quarter":
      return {
        top: group(
          scale,
          (d) => partsOf(d).year * 4 + quarterOf(d),
          (d) => `${partsOf(d).year} Q${quarterOf(d)}`,
        ),
        bottom: group(scale, monthKey, (d) => String(partsOf(d).month)),
      };
  }
}
