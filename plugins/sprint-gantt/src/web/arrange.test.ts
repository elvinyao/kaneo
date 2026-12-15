import { describe, expect, it } from "vite-plus/test";
import { arrange, overlaps, rowCount } from "./arrange.js";

const s = (id: string, start: number, end: number) => ({ id, start, end });

describe("arrange", () => {
  it("keeps saved rows and lets bars that do not overlap share one", () => {
    const at = arrange([s("a", 0, 4), s("b", 5, 9), s("c", 2, 6)], {
      a: 0,
      b: 0,
      c: 1,
    });
    expect(Object.fromEntries(at)).toEqual({ a: 0, b: 0, c: 1 });
  });

  it("pushes a bar that now overlaps its row down, for display only", () => {
    const saved = { a: 0, b: 0 };
    const at = arrange([s("a", 0, 4), s("b", 3, 9)], saved);
    expect(Object.fromEntries(at)).toEqual({ a: 0, b: 1 });
    expect(saved).toEqual({ a: 0, b: 0 });
  });

  it("puts bars with no saved row in the first row with room", () => {
    const at = arrange([s("a", 0, 4), s("new", 6, 7), s("late", 2, 3)], {
      a: 0,
    });
    expect(Object.fromEntries(at)).toEqual({ a: 0, new: 0, late: 1 });
  });

  it("closes up empty rows", () => {
    const at = arrange([s("a", 0, 4), s("b", 0, 4)], { a: 3, b: 7 });
    expect(Object.fromEntries(at)).toEqual({ a: 0, b: 1 });
  });
});

describe("overlaps and rowCount", () => {
  it("counts sharing a day as overlapping", () => {
    expect(overlaps(s("a", 0, 4), s("b", 4, 6))).toBe(true);
    expect(overlaps(s("a", 0, 4), s("b", 5, 6))).toBe(false);
  });

  it("counts rows from the last one used", () => {
    expect(rowCount([0, 2])).toBe(3);
    expect(rowCount([])).toBe(0);
  });
});
