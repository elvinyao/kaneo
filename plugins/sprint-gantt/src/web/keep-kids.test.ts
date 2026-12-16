import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { keepKids } from "./keep-kids.js";
import { frame, item, kid, model } from "./test-model.js";

const m = model(
  [
    frame("s", d("2026-12-01"), d("2026-12-31"), [
      item("first", d("2026-12-01"), d("2026-12-04")),
      item("p", d("2026-12-07"), d("2026-12-18"), {
        row: 1,
        kids: [
          kid("k1", d("2026-12-07"), d("2026-12-08")),
          kid("k2", d("2026-12-09"), d("2026-12-10"), 1),
        ],
      }),
      item("last", d("2026-12-14"), d("2026-12-15"), { row: 2 }),
    ]),
  ],
  [
    item("q", d("2026-12-07"), d("2026-12-11"), {
      kids: [kid("qk", d("2026-12-07"), d("2026-12-08"))],
    }),
    item("lone", d("2026-12-14"), d("2026-12-15"), { row: 1 }),
  ],
);

describe("keepKids", () => {
  it("puts the sub-tasks right under their parent, in its Sprint", () => {
    expect(keepKids(m, "p")).toEqual({
      membership: {
        first: "s",
        p: "s",
        k1: "s",
        k2: "s",
        last: "s",
      },
      rows: { first: 0, p: 1, k1: 2, k2: 3, last: 4, q: 0, lone: 1 },
      lanes: { k1: 0, k2: 1, qk: 0 },
    });
  });

  it("keeps them below every Sprint for a parent there", () => {
    const kept = keepKids(m, "q");
    expect(kept?.membership).not.toHaveProperty("qk");
    expect(kept?.rows).toMatchObject({ q: 0, qk: 1, lone: 2 });
  });

  it("has nothing to keep for a task without sub-tasks, or one not shown", () => {
    expect(keepKids(m, "lone")).toBeNull();
    expect(keepKids(m, "k1")).toBeNull();
  });
});
