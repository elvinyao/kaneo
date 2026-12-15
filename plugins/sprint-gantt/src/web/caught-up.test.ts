import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { caughtUp } from "./caught-up.js";
import type { Model } from "./model.js";
import { frame, item, kid, model as build } from "./test-model.js";

// Sprint S (12/14–sprintEnd) holding p (12/14–12/25) with kid k (12/16–kidEnd).
const model = (kidEnd: string, sprintEnd = "2027-01-08"): Model =>
  build([
    frame("s", d("2026-12-14"), d(sprintEnd), [
      item("p", d("2026-12-14"), d("2026-12-25"), {
        kids: [kid("k", d("2026-12-16"), d(kidEnd))],
      }),
    ]),
  ]);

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
    const [first] = live.frames;
    if (first?.items[0]) first.items[0].end = d("2026-12-31");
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

  it("waits until the live data shows a parent change too", () => {
    const before = model("2026-12-18");
    const after = build([
      frame("s", d("2026-12-14"), d("2027-01-08"), [
        item("p", d("2026-12-14"), d("2026-12-25")),
        item("k", d("2026-12-16"), d("2026-12-18"), { row: 1 }),
      ]),
    ]);
    expect(caughtUp(before, before, after)).toBe(false);
    expect(caughtUp(after, before, after)).toBe(true);
  });
});
