import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { makeCalendar } from "./calendar.js";
import { isKey, keyChanges } from "./keyboard.js";
import { frame, item, kid, model } from "./test-model.js";

const calendar = makeCalendar(new Map(), { weekends: false, holidays: false });
const none = new Set<string>();

// Sprints a (rows 0–1) and b (folded or not), then one row below them.
const m = model(
  [
    frame("a", d("2026-12-01"), d("2026-12-31"), [
      item("p", d("2026-12-14"), d("2026-12-18"), {
        kids: [
          kid("k1", d("2026-12-14"), d("2026-12-15")),
          kid("k2", d("2026-12-16"), d("2026-12-17"), 1),
        ],
      }),
      item("q", d("2026-12-02"), d("2026-12-04"), { row: 1 }),
    ]),
    frame("b", d("2027-01-04"), d("2027-01-29")),
  ],
  [item("x", d("2026-12-07"), d("2026-12-07"))],
);

describe("keyChanges", () => {
  it("knows the arrow keys", () => {
    expect(isKey("ArrowUp")).toBe(true);
    expect(isKey("Enter")).toBe(false);
  });

  it("moves a working day with ← →, or the end with Shift", () => {
    const p = { kind: "item" as const, id: "p" };
    expect(keyChanges(m, p, "ArrowRight", false, calendar, none)).toEqual([
      { mode: "move", start: d("2026-12-15") },
    ]);
    // Monday back one working day is Friday.
    expect(keyChanges(m, p, "ArrowLeft", false, calendar, none)).toEqual([
      { mode: "move", start: d("2026-12-11") },
    ]);
    expect(keyChanges(m, p, "ArrowRight", true, calendar, none)).toEqual([
      { mode: "end", day: d("2026-12-21") },
    ]);
  });

  it("tries each row below or above, across Sprints, nearest first", () => {
    const q = { kind: "item" as const, id: "q" };
    const places = (key: "ArrowUp" | "ArrowDown", folded = none) =>
      keyChanges(m, q, key, false, calendar, folded).map((c) =>
        c.mode === "move" ? c.place : null,
      );
    expect(places("ArrowDown")).toEqual([
      { frameId: "a", row: 2 },
      { frameId: "b", row: 0 },
      { frameId: null, row: 0 },
      { frameId: null, row: 1 },
    ]);
    expect(places("ArrowUp")).toEqual([{ frameId: "a", row: 0 }]);
    // A folded Sprint is skipped.
    expect(places("ArrowDown", new Set(["b"]))[1]).toEqual({
      frameId: null,
      row: 0,
    });
  });

  it("tries the other lanes of a sub-task's parent", () => {
    const k1 = { kind: "kid" as const, id: "k1" };
    const k2 = { kind: "kid" as const, id: "k2" };
    const lanes = (t: typeof k1, key: "ArrowUp" | "ArrowDown") =>
      keyChanges(m, t, key, false, calendar, none).map((c) =>
        c.mode === "move" ? c.place : null,
      );
    expect(lanes(k1, "ArrowDown")).toEqual([
      { parentId: "p", lane: 1 },
      { parentId: "p", lane: 2 },
    ]);
    expect(lanes(k2, "ArrowUp")).toEqual([{ parentId: "p", lane: 0 }]);
    expect(lanes(k1, "ArrowUp")).toEqual([]);
  });

  it("does nothing for a Sprint or a task that is gone", () => {
    expect(
      keyChanges(
        m,
        { kind: "frame", id: "a" },
        "ArrowRight",
        false,
        calendar,
        none,
      ),
    ).toEqual([]);
    expect(
      keyChanges(
        m,
        { kind: "item", id: "gone" },
        "ArrowRight",
        false,
        calendar,
        none,
      ),
    ).toEqual([]);
  });
});
