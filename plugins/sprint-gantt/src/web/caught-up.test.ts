import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { caughtUp } from "./caught-up.js";
import type { Bar, Model } from "./model.js";

const bar = (id: string, start: string, end: string): Bar => ({
  id,
  title: id,
  start: d(start),
  end: d(end),
  status: "todo",
  assigneeName: null,
});
// Sprint S (12/14–sprintEnd) holding p (12/14–12/25) with kid k (12/16–kidEnd).
const model = (kidEnd: string, sprintEnd = "2027-01-08"): Model => ({
  frames: [
    {
      id: "s",
      name: "S",
      start: d("2026-12-14"),
      end: d(sprintEnd),
      items: [
        {
          ...bar("p", "2026-12-14", "2026-12-25"),
          kids: [bar("k", "2026-12-16", kidEnd)],
        },
      ],
    },
  ],
  loose: [],
  undated: 0,
});

describe("caughtUp", () => {
  it("waits until the live data shows a moved task's new dates", () => {
    const before = model("2026-12-18");
    const after = model("2026-12-21");
    expect(caughtUp(before, before, after)).toBe(false);
    expect(caughtUp(after, before, after)).toBe(true);
  });

  it("ignores live changes to tasks the drag did not touch", () => {
    const before = model("2026-12-18");
    const after = model("2026-12-21");
    const live = model("2026-12-21");
    const [frame] = live.frames;
    if (frame?.items[0]) frame.items[0].end = d("2026-12-31");
    expect(caughtUp(live, before, after)).toBe(true);
  });

  it("waits for a resized Sprint too", () => {
    const before = model("2026-12-18");
    const after = model("2026-12-18", "2027-01-15");
    expect(caughtUp(before, before, after)).toBe(false);
    expect(caughtUp(after, before, after)).toBe(true);
    // A Sprint gone from the live data cannot catch up.
    expect(caughtUp({ ...after, frames: [] }, before, after)).toBe(false);
  });
});
