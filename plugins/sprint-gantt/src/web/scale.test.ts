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

describe("rangeFor", () => {
  it("starts day and week views on a Monday before today", () => {
    expect(ymd(rangeFor("day", today, 0))).toEqual([
      "2026-12-07",
      "2027-01-18",
    ]);
    expect(ymd(rangeFor("day", today, 1))).toEqual([
      "2027-01-04",
      "2027-02-15",
    ]);
    expect(ymd(rangeFor("week", today, 0))).toEqual([
      "2026-11-30",
      "2027-03-22",
    ]);
  });

  it("starts month and quarter views on the first of a month", () => {
    expect(ymd(rangeFor("month", today, 0))).toEqual([
      "2026-11-01",
      "2027-06-01",
    ]);
    expect(ymd(rangeFor("month", today, 1))).toEqual([
      "2027-02-01",
      "2027-09-01",
    ]);
    expect(ymd(rangeFor("quarter", today, 0))).toEqual([
      "2026-10-01",
      "2027-10-01",
    ]);
    expect(ymd(rangeFor("quarter", today, -1))).toEqual([
      "2026-04-01",
      "2027-04-01",
    ]);
  });
});

describe("buildScale", () => {
  const week = { from: d("2026-12-14"), to: d("2026-12-21") };

  it("shows every day when nothing is hidden", () => {
    const scale = buildScale(week, makeCalendar(new Map(), false), false, 70);
    expect(scale.days).toHaveLength(7);
    expect(scale.pxPerDay).toBe(10);
    expect(scale.x(d("2026-12-19"))).toBe(50);
  });

  it("drops weekends and holidays and puts a hidden day after the last shown one", () => {
    const holidays = new Map([[d("2026-12-16"), "Holiday"]]);
    const scale = buildScale(week, makeCalendar(holidays, true), true, 80);
    expect(scale.days.map(ymdFromDay)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-17",
      "2026-12-18",
    ]);
    expect(scale.pxPerDay).toBe(20);
    expect(scale.x(d("2026-12-17"))).toBe(40);
    expect(scale.x(d("2026-12-19"))).toBe(80);
  });
});

describe("headerTicks", () => {
  it("labels weeks by their Monday under a month row", () => {
    const scale = buildScale(
      { from: d("2026-11-30"), to: d("2026-12-28") },
      makeCalendar(new Map(), false),
      false,
      280,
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
      rangeFor("quarter", today, 0),
      makeCalendar(new Map(), false),
      false,
      365,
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
  const plain = makeCalendar(new Map(), false);

  it("labels days under their month", () => {
    const { top, bottom } = headerTicks(
      buildScale(range, plain, false, 30),
      "day",
    );
    expect(top.map((t) => t.label)).toEqual(["2026/12", "2027/1"]);
    expect(bottom.map((t) => t.label)).toEqual(["30", "31", "1"]);
  });

  it("labels months under their year", () => {
    const { top, bottom } = headerTicks(
      buildScale(range, plain, false, 30),
      "month",
    );
    expect(top.map((t) => t.label)).toEqual(["2026", "2027"]);
    expect(bottom.map((t) => t.label)).toEqual(["12", "1"]);
  });
});

describe("dayAt", () => {
  const range = { from: d("2026-12-14"), to: d("2026-12-21") };

  it("finds the shown day under a point, and the nearest past either end", () => {
    const scale = buildScale(range, makeCalendar(new Map(), false), true, 50);
    // Mon–Fri shown, 10px each.
    expect(scale.dayAt(25)).toBe(d("2026-12-16"));
    expect(scale.dayAt(-5)).toBe(d("2026-12-14"));
    expect(scale.dayAt(500)).toBe(d("2026-12-18"));
  });

  it("falls back to the first day when every day is hidden", () => {
    const allOff = new Map(
      Array.from({ length: 7 }, (_, i) => [range.from + i, "休"]),
    );
    const scale = buildScale(range, makeCalendar(allOff, true), true, 50);
    expect(scale.days).toEqual([]);
    expect(scale.dayAt(10)).toBe(range.from);
  });
});
