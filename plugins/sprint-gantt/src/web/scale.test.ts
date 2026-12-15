import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d, ymdFromDay } from "../shared/day.js";
import { makeCalendar } from "./calendar.js";
import { buildScale, headerTicks, rangeFor } from "./scale.js";

// 2026-12-16 is a Wednesday.
const today = d("2026-12-16");
const ymd = (r: { from: number; to: number }) => [
  ymdFromDay(r.from),
  ymdFromDay(r.to),
];

const show = { weekends: false, holidays: false };

describe("rangeFor", () => {
  it("covers four months back and eight ahead, in whole months from a Monday", () => {
    // 2026-08-18 is in August; the Monday on or before 8/1 is 7/27.
    expect(ymd(rangeFor(today, []))).toEqual(["2026-07-27", "2027-09-01"]);
  });

  it("reaches further to take in every bar and Sprint", () => {
    const spans = [
      { start: d("2026-03-10"), end: d("2026-03-11") },
      { start: d("2027-01-01"), end: d("2027-12-20") },
    ];
    expect(ymd(rangeFor(today, spans))).toEqual(["2026-01-26", "2028-02-01"]);
  });
});

describe("buildScale", () => {
  const week = { from: d("2026-12-14"), to: d("2026-12-21") };

  it("shows every day when nothing is hidden", () => {
    const scale = buildScale(week, makeCalendar(new Map(), show), false, 10);
    expect(scale.days).toHaveLength(7);
    expect(scale.width).toBe(70);
    expect(scale.hides).toBe(false);
    expect(scale.x(d("2026-12-19"))).toBe(50);
    expect(scale.dayAt(-5)).toBe(d("2026-12-14"));
    expect(scale.dayAt(500)).toBe(d("2026-12-20"));
  });

  it("drops hidden days and puts a hidden day after the last shown one", () => {
    const holidays = new Map([[d("2026-12-16"), "Holiday"]]);
    const hide = { weekends: true, holidays: true };
    const scale = buildScale(week, makeCalendar(holidays, hide), true, 20);
    expect(scale.days.map(ymdFromDay)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-17",
      "2026-12-18",
    ]);
    expect(scale.hides).toBe(true);
    expect(scale.x(d("2026-12-17"))).toBe(40);
    expect(scale.x(d("2026-12-19"))).toBe(80);
  });

  it("hides nothing outside the day view, and has a day even with all hidden", () => {
    const hide = { weekends: true, holidays: false };
    const weekend = { from: d("2026-12-19"), to: d("2026-12-21") };
    const shown = buildScale(weekend, makeCalendar(new Map(), hide), false, 10);
    expect(shown.days).toHaveLength(2);
    const none = buildScale(weekend, makeCalendar(new Map(), hide), true, 10);
    expect(none.days).toEqual([]);
    expect(none.dayAt(0)).toBe(d("2026-12-19"));
  });
});

describe("headerTicks", () => {
  it("labels weeks by their Monday under a month row", () => {
    const scale = buildScale(
      { from: d("2026-11-30"), to: d("2026-12-28") },
      makeCalendar(new Map(), show),
      false,
      10,
    );
    const { top, bottom } = headerTicks(scale, "week");
    expect(bottom.map((t) => [t.label, t.x, t.width])).toEqual([
      ["11/30", 0, 70],
      ["12/7", 70, 70],
      ["12/14", 140, 70],
      ["12/21", 210, 70],
    ]);
    expect(top.map((t) => [t.label, t.x, t.width])).toEqual([
      ["2026/11", 0, 10],
      ["2026/12", 10, 270],
    ]);
  });

  it("groups months under quarters", () => {
    const scale = buildScale(
      { from: d("2026-10-01"), to: d("2027-10-01") },
      makeCalendar(new Map(), show),
      false,
      1,
    );
    const { top, bottom } = headerTicks(scale, "quarter");
    expect(top.map((t) => t.label)).toEqual([
      "2026 Q4",
      "2027 Q1",
      "2027 Q2",
      "2027 Q3",
    ]);
    expect(bottom).toHaveLength(12);
  });
});

describe("headerTicks for days and months", () => {
  const range = { from: d("2026-12-30"), to: d("2027-01-02") };
  const plain = makeCalendar(new Map(), show);

  it("labels days under their month", () => {
    const { top, bottom } = headerTicks(
      buildScale(range, plain, false, 10),
      "day",
    );
    expect(top.map((t) => t.label)).toEqual(["2026/12", "2027/1"]);
    expect(bottom.map((t) => t.label)).toEqual(["30", "31", "1"]);
  });

  it("labels months under their year", () => {
    const { top, bottom } = headerTicks(
      buildScale(range, plain, false, 10),
      "month",
    );
    expect(top.map((t) => t.label)).toEqual(["2026", "2027"]);
    expect(bottom.map((t) => t.label)).toEqual(["12", "1"]);
  });
});

describe("dayAt", () => {
  const range = { from: d("2026-12-14"), to: d("2026-12-21") };

  it("finds the shown day under a point, and the nearest past either end", () => {
    const weekdays = makeCalendar(new Map(), { ...show, weekends: true });
    const scale = buildScale(range, weekdays, true, 10);
    // Mon–Fri shown, 10px each.
    expect(scale.dayAt(25)).toBe(d("2026-12-16"));
    expect(scale.dayAt(-5)).toBe(d("2026-12-14"));
    expect(scale.dayAt(500)).toBe(d("2026-12-18"));
  });

  it("shifts by shown columns so crossing a hidden weekend moves one working day", () => {
    const twoWeeks = { from: d("2026-12-14"), to: d("2026-12-28") };
    const scale = buildScale(
      twoWeeks,
      makeCalendar(new Map(), { ...show, weekends: true }),
      true,
      28,
    );
    // Grab Fri 12/18 (col 4) and drag 1 column right to Mon 12/21 (col 5).
    expect(scale.shift(d("2026-12-17"), 4 * 28 + 10, 5 * 28 + 10)).toBe(
      d("2026-12-18"),
    );
    // Zero-column drag keeps a hidden Saturday unchanged.
    expect(scale.shift(d("2026-12-19"), 4 * 28 + 2, 4 * 28 + 20)).toBe(
      d("2026-12-19"),
    );
    // Clamps to the axis ends, and returns the day when nothing is shown.
    expect(scale.shift(d("2026-12-14"), 200, 0)).toBe(d("2026-12-14"));
    const none = buildScale(
      { from: d("2026-12-19"), to: d("2026-12-21") },
      makeCalendar(new Map(), { ...show, weekends: true }),
      true,
      28,
    );
    expect(none.shift(d("2026-12-19"), 0, 100)).toBe(d("2026-12-19"));
  });
});
