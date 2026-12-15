import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { makeCalendar } from "./calendar.js";
import { applyChange, locate, outOfBounds, overflowingBoxes } from "./edit.js";
import type { Item, Kid, Model } from "./model.js";
import { frame, item, kid, model } from "./test-model.js";

// Weekends are off; 12/14 is a Monday.
const calendar = makeCalendar(new Map(), { weekends: false, holidays: false });

// Sprint s (12/1–12/31): row 0 holds p (12/14–12/18, kids k1 and k2) and
// q (12/21–12/23); row 1 holds r (12/2–12/4). Below the Sprints: x (12/7).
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
        item("q", d("2026-12-21"), d("2026-12-23")),
        item("r", d("2026-12-02"), d("2026-12-04"), { row: 1 }),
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
const rowOf = (m: Model | null, id: string) => (find(m, id) as Item).row;
const ymd = (m: Model | null, id: string) => {
  const b = find(m, id);
  return [b.start, b.end].map((x) =>
    new Date(x * 86_400_000).toISOString().slice(0, 10),
  );
};

describe("applyChange: dates", () => {
  it("moves an item keeping its working days, and its sub-tasks with it", () => {
    // 12/15 Tue to 12/21 Mon: 5 working days, over the weekend.
    const m = applyChange(
      base(),
      { kind: "item", id: "p" },
      { mode: "move", start: d("2026-12-15") },
      calendar,
    );
    // q (12/21–) is now in the way.
    expect(m).toBeNull();
    const free = base();
    free.frames[0]?.items.splice(1, 1);
    const moved = applyChange(
      free,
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

  it("puts an item in a row it fits, and closes the row it left", () => {
    const m = move("r", { frameId: "s", row: 0 });
    expect(m?.frames[0]?.items.map((i) => [i.id, i.row])).toEqual([
      ["r", 0],
      ["p", 0],
      ["q", 0],
    ]);
    expect(m?.frames[0]?.rows).toBe(1);
    expect(move("q", { frameId: "s", row: 1 })?.frames[0]?.rows).toBe(2);
  });

  it("refuses a row where the item would overlap", () => {
    expect(move("q", { frameId: "s", row: 0 }, d("2026-12-17"))).toBeNull();
  });

  it("moves an item to another Sprint only when it fits there", () => {
    expect(move("q", { frameId: "t", row: 0 })).toBeNull();
    const m = move("q", { frameId: "t", row: 0 }, d("2027-01-05"));
    expect(m?.frames[1]?.items.map((i) => i.id)).toEqual(["q"]);
    expect(m?.frames[0]?.items.map((i) => i.id)).toEqual(["p", "r"]);
  });

  it("takes an item out of every Sprint, and keeps it for an unknown one", () => {
    const out = move("q", { frameId: null, row: 1 });
    expect(out?.loose.map((i) => [i.id, i.row])).toEqual([
      ["x", 0],
      ["q", 1],
    ]);
    const kept = move("q", { frameId: "gone", row: 2 });
    expect(kept?.frames[0]?.items.map((i) => [i.id, i.row])).toEqual([
      ["p", 0],
      ["r", 1],
      ["q", 2],
    ]);
  });

  it("puts a sub-task in another lane of its parent, if it fits", () => {
    const m = move("k1", { lane: 1 });
    expect(laneOf(m, "k1")).toBe(0);
    expect(laneOf(m, "k2")).toBe(0);
    expect(move("k1", { lane: 1 }, d("2026-12-15"))).toBeNull();
  });

  it("ignores a place of the wrong kind", () => {
    expect(rowOf(move("q", { lane: 3 }), "q")).toBe(0);
    expect(laneOf(move("k1", { frameId: null, row: 3 }), "k1")).toBe(0);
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
    expect(
      applyChange(
        stray(),
        { kind: "item", id: "q" },
        { mode: "move", start: d("2026-12-16") },
        calendar,
      ),
    ).toBeNull();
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
      { mode: "move", start: d("2026-12-14"), place: { lane: 1 } },
      calendar,
    );
    expect(onto).toBeNull();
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
