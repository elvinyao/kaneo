import type { Calendar } from "./calendar.js";
import { dayFromYmd, partsOf } from "../shared/day.js";

export type ViewScale = "day" | "week" | "month" | "quarter";

const monday = (day: number) => day - ((partsOf(day).weekday + 6) % 7);
const firstOfMonth = (day: number, add = 0) => {
  const p = partsOf(day);
  const months = p.year * 12 + (p.month - 1) + add;
  const ymd = `${Math.floor(months / 12)}-${String((months % 12) + 1).padStart(2, "0")}-01`;
  return dayFromYmd(ymd);
};

// Visible range for a scale. `page` moves whole pages back (<0) or forward.
export function rangeFor(scale: ViewScale, today: number, page: number) {
  switch (scale) {
    case "day": {
      const from = monday(today) - 7 + page * 28;
      return { from, to: from + 42 };
    }
    case "week": {
      const from = monday(today) - 14 + page * 56;
      return { from, to: from + 16 * 7 };
    }
    case "month":
      return {
        from: firstOfMonth(today, -1 + page * 3),
        to: firstOfMonth(today, 6 + page * 3),
      };
    case "quarter": {
      const p = partsOf(today);
      const quarterStart = firstOfMonth(today, -((p.month - 1) % 3));
      return {
        from: firstOfMonth(quarterStart, page * 6),
        to: firstOfMonth(quarterStart, 12 + page * 6),
      };
    }
  }
}

export type Scale = {
  days: number[];
  pxPerDay: number;
  x(day: number): number;
  // The shown day under a point; the nearest one past either end.
  dayAt(x: number): number;
  hidesOffDays: boolean;
};

export function buildScale(
  range: { from: number; to: number },
  calendar: Calendar,
  hideOffDays: boolean,
  width: number,
): Scale {
  const days: number[] = [];
  for (let d = range.from; d < range.to; d++) {
    if (!(hideOffDays && calendar.isOff(d))) days.push(d);
  }
  const pxPerDay = width / Math.max(days.length, 1);
  // A hidden day sits where the next shown day starts.
  const indexOf = (day: number) => {
    const index = days.findIndex((d) => d >= day);
    return index === -1 ? days.length : index;
  };
  return {
    days,
    pxPerDay,
    x: (day) => indexOf(day) * pxPerDay,
    // With every day hidden (a holiday list covering the whole range), the
    // range's first day still gives new tasks a sensible date.
    dayAt: (x) =>
      days[Math.min(Math.max(Math.floor(x / pxPerDay), 0), days.length - 1)] ??
      range.from,
    hidesOffDays: hideOffDays,
  };
}

export type Tick = { x: number; width: number; label: string };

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
      ticks.push({ x: i * scale.pxPerDay, width: 0, label: label(day) });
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
