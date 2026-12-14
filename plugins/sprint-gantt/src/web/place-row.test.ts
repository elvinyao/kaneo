import { describe, expect, it } from "vite-plus/test";
import { placeRow } from "./place-row.js";

const groups = [
  { sprintId: "s1", ids: ["a", "b", "c"] },
  { sprintId: null, ids: ["x", "y"] },
];

describe("placeRow", () => {
  it("reorders inside a group, counting the shown rows", () => {
    expect(placeRow(groups, "a", { sprintId: "s1", index: 2 })).toEqual({
      order: ["b", "a", "c", "x", "y"],
      sprintId: "s1",
      moved: false,
    });
    expect(placeRow(groups, "c", { sprintId: "s1", index: 0 })?.order).toEqual([
      "c",
      "a",
      "b",
      "x",
      "y",
    ]);
  });

  it("moves a row into another group", () => {
    expect(placeRow(groups, "y", { sprintId: "s1", index: 1 })).toEqual({
      order: ["a", "y", "b", "c", "x"],
      sprintId: "s1",
      moved: true,
    });
  });

  it("returns null when the row lands where it was", () => {
    expect(placeRow(groups, "b", { sprintId: "s1", index: 1 })).toBeNull();
    expect(placeRow(groups, "b", { sprintId: "s1", index: 2 })).toBeNull();
  });
});

describe("placeRow with stale input", () => {
  it("returns null for an unknown row or Sprint", () => {
    expect(placeRow(groups, "gone", { sprintId: null, index: 0 })).toBeNull();
    expect(placeRow(groups, "a", { sprintId: "gone", index: 0 })).toBeNull();
  });
});
