import { describe, expect, it } from "vite-plus/test";
import { assignLanes } from "./lanes.js";

const bar = (id: string, start: number, end: number) => ({
  id,
  title: id,
  start,
  end,
  status: "todo" as const,
  assigneeName: null,
});

describe("assignLanes", () => {
  it("stacks only overlapping bars, earliest first", () => {
    const { lanes, count } = assignLanes([
      bar("c", 4, 6),
      bar("a", 1, 3),
      bar("b", 2, 5),
    ]);
    expect(count).toBe(2);
    expect(lanes.map((l) => [l.bar.id, l.lane])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 0],
    ]);
  });

  it("keeps one lane for a row without sub-tasks", () => {
    expect(assignLanes([])).toEqual({ lanes: [], count: 1 });
  });
});
