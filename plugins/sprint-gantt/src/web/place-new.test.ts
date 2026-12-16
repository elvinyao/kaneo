import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { makeCalendar } from "./calendar.js";
import { placeNew } from "./place-new.js";
import { frame, item, kid, model } from "./test-model.js";

const calendar = makeCalendar(new Map(), { weekends: false, holidays: false });
// Tuesday.
const today = d("2026-12-15");
const m = model(
  [
    frame("s", d("2026-12-01"), d("2026-12-31"), [
      item("p", d("2026-12-14"), d("2026-12-18"), {
        kids: [kid("k1", d("2026-12-14"), d("2026-12-15"))],
      }),
      item("lone", d("2026-12-01"), d("2026-12-02"), { row: 1 }),
    ]),
    frame("t", d("2027-01-04"), d("2027-01-29")),
  ],
  [item("x", d("2026-12-07"), d("2026-12-07"))],
);

describe("placeNew", () => {
  it("starts today in a running Sprint, on a new row at its bottom", () => {
    expect(
      placeNew(m, { kind: "item", sprintId: "s" }, 2, today, calendar),
    ).toEqual({ start: d("2026-12-15"), end: d("2026-12-16"), slot: 2 });
  });

  it("starts a later Sprint on its first day", () => {
    expect(
      placeNew(m, { kind: "item", sprintId: "t" }, 3, today, calendar),
    ).toEqual({ start: d("2027-01-04"), end: d("2027-01-06"), slot: 0 });
  });

  it("puts a task with no Sprint on a new row below them, from today", () => {
    expect(
      placeNew(m, { kind: "item", sprintId: null }, 1, today, calendar),
    ).toEqual({ start: today, end: today, slot: 1 });
  });

  it("puts a sub-task in the first free lane of its parent", () => {
    expect(
      placeNew(m, { kind: "kid", parentId: "p" }, 1, today, calendar),
    ).toEqual({ start: today, end: today, slot: 1 });
    expect(
      placeNew(m, { kind: "kid", parentId: "lone" }, 1, today, calendar),
    ).toEqual({ start: today, end: today, slot: 0 });
  });

  it("moves a sub-task earlier to end with its parent", () => {
    // p runs 12/14–12/18: three days from today would end on 12/17, four on 12/18.
    expect(
      placeNew(m, { kind: "kid", parentId: "p" }, 4, today, calendar),
    ).toEqual({ start: today, end: d("2026-12-18"), slot: 1 });
    expect(
      placeNew(m, { kind: "kid", parentId: "p" }, 5, today, calendar),
    ).toEqual({ start: d("2026-12-14"), end: d("2026-12-18"), slot: 1 });
    // Longer than the parent: it starts with it and runs past its end.
    expect(
      placeNew(m, { kind: "kid", parentId: "p" }, 7, today, calendar),
    ).toEqual({ start: d("2026-12-14"), end: d("2026-12-22"), slot: 1 });
  });

  it("starts on the next working day, even for a parent that is gone", () => {
    const saturday = d("2026-12-19");
    expect(
      placeNew(m, { kind: "kid", parentId: "gone" }, 1, saturday, calendar),
    ).toEqual({ start: d("2026-12-21"), end: d("2026-12-21"), slot: 0 });
  });
});
