import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { makeCalendar } from "./calendar.js";
import {
  applyChange,
  locate,
  nearestValid,
  outOfBounds,
  overflowingBoxes,
} from "./edit.js";
import type { Kid, Model } from "./model.js";
import { frame, item, kid, model } from "./test-model.js";

// Weekends are off; 12/14 is a Monday.
const calendar = makeCalendar(new Map(), { weekends: false, holidays: false });

// Sprint s (12/1–12/31): p (12/14–12/18, kids k1 and k2), then q
// (12/21–12/23), then r (12/2–12/4), each on its own row. Below the
// Sprints: x (12/7).
const base = (): Model =>
  model(
    [
      frame("s", d("2026-12-01"), d("2026-12-31"), [
        item("p", d("2026-12-14"), d("2026-12-18"), {
          kids: [
            kid("k1", d("2026-12-16"), d("2026-12-17")),
            kid("k2", d("2026-12-14"), d("2026-12-15"), 1),
          ],
        }),
        item("q", d("2026-12-21"), d("2026-12-23"), { row: 1 }),
        item("r", d("2026-12-02"), d("2026-12-04"), { row: 2 }),
      ]),
      frame("t", d("2027-01-04"), d("2027-01-29")),
    ],
    [item("x", d("2026-12-07"), d("2026-12-07"))],
  );

const find = (m: Model | null, id: string) => {
  const at = m && locate(m, { kind: id.startsWith("k") ? "kid" : "item", id });
  if (!at || at.kind === "frame") throw new Error(`no ${id}`);
  return at.kind === "kid" ? at.kid : at.item;
};
const laneOf = (m: Model | null, id: string) => (find(m, id) as Kid).lane;
const ymd = (m: Model | null, id: string) => {
  const b = find(m, id);
  return [b.start, b.end].map((x) =>
    new Date(x * 86_400_000).toISOString().slice(0, 10),
  );
};

describe("applyChange: dates", () => {
  it("moves an item keeping its working days, and its sub-tasks with it", () => {
    // 12/15 Tue to 12/21 Mon: 5 working days, over the weekend. q is on a
    // row of its own, so it is not in the way.
    const moved = applyChange(
      base(),
      { kind: "item", id: "p" },
      { mode: "move", start: d("2026-12-15") },
      calendar,
    );
    expect(ymd(moved, "p")).toEqual(["2026-12-15", "2026-12-21"]);
    // One working day later each: Wed–Thu becomes Thu–Fri.
    expect(ymd(moved, "k1")).toEqual(["2026-12-17", "2026-12-18"]);
    expect(ymd(moved, "k2")).toEqual(["2026-12-15", "2026-12-16"]);
  });

  it("starts a move that lands on a weekend on the next working day", () => {
    const m = applyChange(
      base(),
      { kind: "kid", id: "k1" },
      { mode: "move", start: d("2026-12-12") },
      calendar,
    );
    // Saturday 12/12 becomes Monday 12/14; k2 is in another lane.
    expect(ymd(m, "k1")).toEqual(["2026-12-14", "2026-12-15"]);
  });

  it("changes either end on working days, never past the other end", () => {
    const later = applyChange(
      base(),
      { kind: "item", id: "q" },
      { mode: "end", day: d("2026-12-27") },
      calendar,
    );
    expect(ymd(later, "q")).toEqual(["2026-12-21", "2026-12-25"]);
    const start = applyChange(
      base(),
      { kind: "item", id: "q" },
      { mode: "start", day: d("2026-12-26") },
      calendar,
    );
    expect(ymd(start, "q")).toEqual(["2026-12-23", "2026-12-23"]);
    const end = applyChange(
      base(),
      { kind: "item", id: "q" },
      { mode: "end", day: d("2026-12-19") },
      calendar,
    );
    expect(ymd(end, "q")).toEqual(["2026-12-21", "2026-12-21"]);
  });

  it("refuses an item outside its Sprint or a sub-task outside its parent", () => {
    expect(
      applyChange(
        base(),
        { kind: "item", id: "q" },
        { mode: "end", day: d("2027-01-05") },
        calendar,
      ),
    ).toBeNull();
    expect(
      applyChange(
        base(),
        { kind: "kid", id: "k1" },
        { mode: "end", day: d("2026-12-21") },
        calendar,
      ),
    ).toBeNull();
    expect(
      applyChange(
        base(),
        { kind: "item", id: "p" },
        { mode: "end", day: d("2026-12-16") },
        calendar,
      ),
    ).toBeNull();
  });

  it("changes a Sprint's dates but never moves it, or drops its items", () => {
    const longer = applyChange(
      base(),
      { kind: "frame", id: "s" },
      { mode: "end", day: d("2027-01-03") },
      calendar,
    );
    expect(longer?.frames[0]?.end).toBe(d("2027-01-03"));
    const start = applyChange(
      base(),
      { kind: "frame", id: "s" },
      { mode: "start", day: d("2026-11-30") },
      calendar,
    );
    expect(start?.frames[0]?.start).toBe(d("2026-11-30"));
    expect(
      applyChange(
        base(),
        { kind: "frame", id: "s" },
        { mode: "end", day: d("2026-12-20") },
        calendar,
      ),
    ).toBeNull();
    expect(
      applyChange(
        base(),
        { kind: "frame", id: "s" },
        { mode: "move", start: d("2026-12-02") },
        calendar,
      ),
    ).toBeNull();
    expect(
      applyChange(
        base(),
        { kind: "frame", id: "gone" },
        { mode: "end", day: 0 },
        calendar,
      ),
    ).toBeNull();
  });
});

describe("applyChange: rows and lanes", () => {
  const move = (id: string, place: object, start?: number) => {
    const m = base();
    const b = find(m, id);
    return applyChange(
      m,
      { kind: id.startsWith("k") ? "kid" : "item", id },
      { mode: "move", start: start ?? b.start, place: place as never },
      calendar,
    );
  };

  const rows = (m: Model | null, frame = 0) =>
    m?.frames[frame]?.items.map((i) => [i.id, i.row]);

  it("puts an item on another row, taking the place of the task there", () => {
    expect(rows(move("r", { frameId: "s", row: 0 }))).toEqual([
      ["r", 0],
      ["p", 1],
      ["q", 2],
    ]);
    expect(rows(move("p", { frameId: "s", row: 2 }))).toEqual([
      ["q", 0],
      ["r", 1],
      ["p", 2],
    ]);
    expect(move("q", { frameId: "s", row: 1 })?.frames[0]?.rows).toBe(3);
  });

  it("moves an item to another Sprint only when it fits there", () => {
    expect(move("q", { frameId: "t", row: 0 })).toBeNull();
    const m = move("q", { frameId: "t", row: 0 }, d("2027-01-05"));
    expect(rows(m, 1)).toEqual([["q", 0]]);
    expect(rows(m)).toEqual([
      ["p", 0],
      ["r", 1],
    ]);
  });

  it("takes an item out of every Sprint, but never into an unknown one", () => {
    const out = move("q", { frameId: null, row: 1 });
    expect(out?.loose.map((i) => [i.id, i.row])).toEqual([
      ["x", 0],
      ["q", 1],
    ]);
    expect(move("q", { frameId: "gone", row: 2 })).toBeNull();
  });

  it("puts a sub-task in another lane of its parent, if it fits", () => {
    const m = move("k1", { parentId: "p", lane: 1 });
    expect(laneOf(m, "k1")).toBe(0);
    expect(laneOf(m, "k2")).toBe(0);
    expect(move("k1", { parentId: "p", lane: 1 }, d("2026-12-15"))).toBeNull();
  });

  it("makes a task the sub-task of a box it fits in", () => {
    expect(move("q", { parentId: "p", lane: 2 })).toBeNull();
    const m = move("q", { parentId: "p", lane: 2 }, d("2026-12-14"));
    expect(find(m, "q")).toMatchObject({ lane: 2 });
    expect(rows(m)).toEqual([
      ["p", 0],
      ["r", 1],
    ]);
    expect(locate(m as Model, { kind: "item", id: "q" })).toMatchObject({
      kind: "kid",
      item: { id: "p" },
    });
  });

  it("keeps a task with sub-tasks on top, and a task out of itself", () => {
    expect(move("p", { parentId: "q", lane: 0 })).toBeNull();
    expect(move("q", { parentId: "q", lane: 0 })).toBeNull();
    expect(move("q", { parentId: "gone", lane: 0 })).toBeNull();
  });

  it("takes a sub-task out of its box onto a row", () => {
    const m = move("k1", { frameId: "s", row: 1 });
    expect(rows(m)).toEqual([
      ["p", 0],
      ["k1", 1],
      ["q", 2],
      ["r", 3],
    ]);
    expect(find(m, "p")).toMatchObject({ kids: [{ id: "k2" }] });
    expect(find(m, "k1")).toMatchObject({ kids: [], lanes: 1 });
  });

  it("moves a sub-task to another parent", () => {
    const m = move("k1", { parentId: "q", lane: 0 }, d("2026-12-21"));
    expect(find(m, "q")).toMatchObject({ kids: [{ id: "k1", lane: 0 }] });
    expect(find(m, "p")).toMatchObject({ kids: [{ id: "k2" }] });
    // Outside q's dates: held back.
    expect(move("k1", { parentId: "q", lane: 0 })).toBeNull();
  });

  it("keeps every date of a task that only changes row", () => {
    const m = base();
    const r = find(m, "r");
    // A start on a Saturday stays.
    r.start = d("2026-12-05");
    const moved = applyChange(
      m,
      { kind: "item", id: "r" },
      { mode: "move", start: r.start, place: { frameId: "s", row: 0 } },
      calendar,
    );
    expect(ymd(moved, "r")).toEqual(["2026-12-05", "2026-12-04"]);
    // Moving a bar from Saturday to Monday keeps the same next working day (0 diff).
    const sun = applyChange(
      m,
      { kind: "item", id: "r" },
      { mode: "move", start: d("2026-12-07") },
      calendar,
    );
    expect(ymd(sun, "r")[0]).toBe("2026-12-07");
  });
});

describe("applyChange: bars already outside their box", () => {
  const stray = () => {
    const m = base();
    const s = m.frames[0];
    if (!s) throw new Error("fixture");
    s.end = d("2026-12-20");
    return m;
  };

  it("lets them move anywhere free, so they can be pulled back", () => {
    const m = applyChange(
      stray(),
      { kind: "item", id: "q" },
      { mode: "move", start: d("2026-12-24") },
      calendar,
    );
    expect(ymd(m, "q")).toEqual(["2026-12-24", "2026-12-28"]);
  });

  it("lets a Sprint change even while an item sticks out", () => {
    const m = applyChange(
      stray(),
      { kind: "frame", id: "s" },
      { mode: "start", day: d("2026-11-30") },
      calendar,
    );
    expect(m?.frames[0]?.start).toBe(d("2026-11-30"));
  });

  it("still refuses to drop a stray task into another Sprint or parent it does not fit", () => {
    expect(
      applyChange(
        stray(),
        { kind: "item", id: "q" },
        {
          mode: "move",
          start: d("2026-12-21"),
          place: { parentId: "p", lane: 0 },
        },
        calendar,
      ),
    ).toBeNull();
    expect(
      applyChange(
        stray(),
        { kind: "item", id: "q" },
        {
          mode: "move",
          start: d("2026-12-21"),
          place: { frameId: "t", row: 0 },
        },
        calendar,
      ),
    ).toBeNull();
    // Moving it out of every Sprint is always allowed.
    const out = applyChange(
      stray(),
      { kind: "item", id: "q" },
      {
        mode: "move",
        start: d("2026-12-21"),
        place: { frameId: null, row: 1 },
      },
      calendar,
    );
    expect(out?.loose.map((i) => i.id)).toEqual(["x", "q"]);
  });

  it("lets a stray sub-task move, but not onto another", () => {
    const m = base();
    const k1 = find(m, "k1");
    k1.end = d("2026-12-22");
    const ok = applyChange(
      m,
      { kind: "kid", id: "k1" },
      { mode: "move", start: d("2026-12-21") },
      calendar,
    );
    expect(ymd(ok, "k1")[0]).toBe("2026-12-21");
    const onto = applyChange(
      m,
      { kind: "kid", id: "k1" },
      {
        mode: "move",
        start: d("2026-12-14"),
        place: { parentId: "p", lane: 1 },
      },
      calendar,
    );
    expect(onto).toBeNull();
  });
});

describe("nearestValid", () => {
  it("stops a move or a stretch at the limit it ran into", () => {
    // k1 (Wed–Thu) pushed past p's Friday end stops at Thu–Fri.
    const kid = nearestValid(
      base(),
      { kind: "kid", id: "k1" },
      { mode: "move", start: d("2026-12-24") },
      calendar,
    );
    expect(ymd(kid, "k1")).toEqual(["2026-12-17", "2026-12-18"]);
    // q's start pulled past its own end stops on that end.
    const start = nearestValid(
      base(),
      { kind: "item", id: "q" },
      { mode: "start", day: d("2026-12-30") },
      calendar,
    );
    expect(ymd(start, "q")).toEqual(["2026-12-23", "2026-12-23"]);
    // q's end pushed past Sprint s's end stops on that end.
    const end = nearestValid(
      base(),
      { kind: "item", id: "q" },
      { mode: "end", day: d("2027-01-08") },
      calendar,
    );
    expect(ymd(end, "q")).toEqual(["2026-12-21", "2026-12-31"]);
    // Sprint s may not start after r, its earliest task.
    const frame = nearestValid(
      base(),
      { kind: "frame", id: "s" },
      { mode: "start", day: d("2026-12-10") },
      calendar,
    );
    expect(frame?.frames[0]?.start).toBe(d("2026-12-02"));
  });

  it("gives nothing for an unknown task or a place it cannot go", () => {
    const m = base();
    expect(
      nearestValid(
        m,
        { kind: "item", id: "nope" },
        { mode: "end", day: 0 },
        calendar,
      ),
    ).toBeNull();
    expect(
      nearestValid(
        m,
        { kind: "item", id: "x" },
        {
          mode: "move",
          start: d("2026-12-08"),
          place: { frameId: "nope", row: 0 },
        },
        calendar,
      ),
    ).toBeNull();
  });
});

describe("outOfBounds and overflowingBoxes", () => {
  it("flags bars outside their box and the boxes they spill out of", () => {
    const m = base();
    find(m, "q").end = d("2027-01-02");
    find(m, "k2").start = d("2026-12-11");
    expect([...outOfBounds(m)].sort()).toEqual(["k2", "q"]);
    expect([...overflowingBoxes(m)].sort()).toEqual(["p", "s"]);
    expect(outOfBounds(base()).size).toBe(0);
  });
});
