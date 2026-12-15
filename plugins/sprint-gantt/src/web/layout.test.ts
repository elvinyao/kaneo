import { describe, expect, it } from "vite-plus/test";
import { boxAt, laneAt, laneY, layoutRows, rowAt, stripOf } from "./layout.js";
import { frame, item, kid, model } from "./test-model.js";

// Sprint s: row 0 holds t, a box with two lanes. Below it: x, a plain bar.
const m = model(
  [
    frame("s", 0, 30, [
      item("t", 0, 10, { kids: [kid("k1", 0, 5), kid("k2", 3, 8, 1)] }),
    ]),
  ],
  [item("x", 0, 2)],
);
const none = new Set<string>();

describe("layoutRows", () => {
  it("stacks a Sprint's header and rows, then the rows below every Sprint", () => {
    const l = layoutRows(m, none);
    const [s, loose] = l.groups;
    expect([s?.headY, s?.top, s?.bottom]).toEqual([44, 44, 148]);
    // A box of two lanes: 18 + 2 × 24 + 4, in a row 6px taller.
    expect(s?.bands).toEqual([{ y: 72, h: 76, item: m.frames[0]?.items[0] }]);
    expect(l.boxes.map((b) => [b.item.id, b.y, b.h, b.lanes])).toEqual([
      ["t", 75, 70, 2],
      ["x", 174, 20, 0],
    ]);
    expect(loose?.headY).toBeNull();
    expect(l.divider).toBe(162);
    expect(l.height).toBe(208);
    const box = l.boxes[0];
    if (!box) throw new Error("no box");
    expect(laneY(box, 1)).toBe(75 + 18 + 24 + 2);
  });

  it("draws a folded Sprint as its header only", () => {
    const l = layoutRows(m, new Set(["s"]));
    expect(l.groups[0]?.bands).toEqual([]);
    expect(l.boxes.map((b) => b.item.id)).toEqual(["x"]);
  });

  it("adds an empty row to every group, and a lane to one box, for editors", () => {
    const l = layoutRows(model([frame("s", 0, 30, m.frames[0]?.items)]), none, {
      row: true,
      laneOf: "t",
    });
    expect(l.groups.map((g) => g.bands.length)).toEqual([2, 1]);
    expect(l.groups[1]?.bands[0]?.item).toBeNull();
    // The empty rows are slim strips.
    expect(l.groups.map((g) => g.bands.at(-1)?.h)).toEqual([10, 10]);
    expect(l.boxes[0]?.lanes).toBe(3);
  });

  it("has no divider without Sprints, or with nothing below them", () => {
    expect(layoutRows(model([], m.loose), none).divider).toBeNull();
    expect(layoutRows(model(m.frames), none).groups).toHaveLength(1);
    expect(layoutRows(model(m.frames), none).divider).toBeNull();
  });
});

describe("rowAt and laneAt", () => {
  const l = layoutRows(m, none, { row: true, laneOf: null });

  it("finds the Sprint and row under a point", () => {
    expect(rowAt(l, 80)).toEqual({ frameId: "s", row: 0 });
    // The slim empty row under t: 148 to 158.
    expect(rowAt(l, 150)).toEqual({ frameId: "s", row: 1 });
    // The Sprint's header: its first row is nearest.
    expect(rowAt(l, 50)).toEqual({ frameId: "s", row: 0 });
    // The gap and divider before x (178): the nearer of s's empty row and x.
    expect(rowAt(l, 160)).toEqual({ frameId: "s", row: 1 });
    expect(rowAt(l, 172)).toEqual({ frameId: null, row: 0 });
    // Below everything: the empty row at the bottom.
    expect(rowAt(l, 5000)).toEqual({ frameId: null, row: 1 });
  });

  it("finds the strip a task takes: its row, or its lane", () => {
    expect(stripOf(l, "t")).toEqual({ y: 72, h: 76 });
    expect(stripOf(l, "k2")).toEqual({ y: 75 + 18 + 24, h: 24 });
    expect(stripOf(l, "nope")).toBeNull();
  });

  it("finds nothing below a folded Sprint that is last", () => {
    const folded = layoutRows(model(m.frames), new Set(["s"]));
    expect(rowAt(folded, 5000)).toBeUndefined();
  });

  it("keeps a lane inside its box", () => {
    const box = l.boxes[0];
    if (!box) throw new Error("no box");
    expect(laneAt(box, box.y + 18 + 30)).toBe(1);
    expect(laneAt(box, box.y)).toBe(0);
    expect(laneAt(box, box.y + 500)).toBe(1);
    expect(laneAt({ ...box, lanes: 0 }, box.y + 500)).toBe(0);
  });

  it("finds the box whose lanes are under a point, not its head", () => {
    expect(boxAt(l, 75 + 18 + 1)?.item.id).toBe("t");
    expect(boxAt(l, 75 + 69)?.item.id).toBe("t");
    expect(boxAt(l, 75 + 10)).toBeNull();
    expect(boxAt(l, 75 + 70)).toBeNull();
    // x is a plain bar: no lanes to drop into.
    expect(boxAt(l, 180)).toBeNull();
  });
});
