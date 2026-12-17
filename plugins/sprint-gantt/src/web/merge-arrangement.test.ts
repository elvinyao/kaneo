import { describe, expect, it } from "vite-plus/test";
import { mergeArrangement } from "./merge-arrangement.js";
import type { Arrangement } from "./model.js";

// Below every Sprint.
const NONE = "-";

// An arrangement from each Sprint's tasks, top to bottom.
function placed(
  groups: Record<string, string[]>,
  lanes: Record<string, number> = {},
): Arrangement {
  const membership: Record<string, string> = {};
  const rows: Record<string, number> = {};
  for (const [sprint, ids] of Object.entries(groups))
    ids.forEach((id, row) => {
      if (sprint !== NONE) membership[id] = sprint;
      rows[id] = row;
    });
  return { membership, rows, lanes };
}

const known = (...ids: string[]) => new Set(ids);

// S and T are Sprints. `saved` is the plan, `before` and `after` what the
// gantt drew around one edit; tasks whose ids start with H are hidden by
// Kaneo's filters, so only `saved` has them.
describe("mergeArrangement", () => {
  it("is what the gantt drew when no task is hidden", () => {
    // B and C were never placed by hand, so the plan has no row for them.
    const saved = placed({ S: ["A"] }, { K: 0 });
    const before = placed({ S: ["A", "B"], [NONE]: ["C"] }, { K: 0 });
    const after = placed({ S: ["B", "A"], [NONE]: ["C"] }, { K: 1 });
    expect(
      mergeArrangement(saved, before, after, known("A", "B", "C", "K")),
    ).toEqual(after);
  });

  it("keeps a hidden task under the task it was under when another moves above both", () => {
    expect(
      mergeArrangement(
        placed({ S: ["A", "H", "B"] }),
        placed({ S: ["A", "B"] }),
        placed({ S: ["B", "A"] }),
        known("A", "H", "B"),
      ),
    ).toEqual(placed({ S: ["B", "A", "H"] }));
  });

  it("keeps a hidden task at the top when another moves to the top", () => {
    expect(
      mergeArrangement(
        placed({ S: ["H", "A", "B"] }),
        placed({ S: ["A", "B"] }),
        placed({ S: ["B", "A"] }),
        known("H", "A", "B"),
      ),
    ).toEqual(placed({ S: ["H", "B", "A"] }));
  });

  it("keeps hidden tasks in their Sprint when a shown one leaves it", () => {
    expect(
      mergeArrangement(
        placed({ S: ["A", "H1", "B", "H2"] }),
        placed({ S: ["A", "B"] }),
        placed({ S: ["A"], [NONE]: ["B"] }),
        known("A", "H1", "B", "H2"),
      ),
    ).toEqual(placed({ S: ["A", "H1", "H2"], [NONE]: ["B"] }));
  });

  it("moves a hidden task to the top when the task above it goes to another Sprint", () => {
    expect(
      mergeArrangement(
        placed({ S: ["A", "H"], T: ["Y"] }),
        placed({ S: ["A"], T: ["Y"] }),
        placed({ T: ["Y", "A"] }),
        known("A", "H", "Y"),
      ),
    ).toEqual(placed({ S: ["H"], T: ["Y", "A"] }));
  });

  it("keeps a task dropped in from another Sprint where it landed, above the hidden task", () => {
    expect(
      mergeArrangement(
        placed({ S: ["A", "H", "B"], T: ["X"] }),
        placed({ S: ["A", "B"], T: ["X"] }),
        placed({ S: ["A", "X", "B"] }),
        known("A", "H", "B", "X"),
      ),
    ).toEqual(placed({ S: ["A", "X", "H", "B"] }));
  });

  it("keeps the order of a Sprint whose tasks are all hidden, renumbered from 0", () => {
    const saved: Arrangement = {
      membership: { H1: "S", H2: "S", A: "T", B: "T" },
      rows: { H1: 7, H2: 3, A: 0, B: 1 },
      lanes: {},
    };
    expect(
      mergeArrangement(
        saved,
        placed({ T: ["A", "B"] }),
        placed({ T: ["B", "A"] }),
        known("H1", "H2", "A", "B"),
      ),
    ).toEqual(placed({ S: ["H2", "H1"], T: ["B", "A"] }));
  });

  it("gives every task of a group its own row when old saves share one", () => {
    // Saved by the quick create before this fix: H and A both on row 0. A
    // shared row keeps the order of the ids.
    const saved: Arrangement = {
      membership: { H: "S", A: "S", N: "S", H2: "T", H1: "T" },
      rows: { H: 0, A: 0, N: 1, H2: 0, H1: 0 },
      lanes: {},
    };
    expect(
      mergeArrangement(
        saved,
        placed({ S: ["A", "N"] }),
        placed({ S: ["N", "A"] }),
        known("H", "A", "N", "H1", "H2"),
      ),
    ).toEqual(placed({ S: ["N", "A", "H"], T: ["H1", "H2"] }));
  });

  it("keeps the lanes of the sub-tasks of a hidden parent", () => {
    const saved: Arrangement = {
      membership: { P: "S", A: "S", B: "S" },
      rows: { P: 0, A: 1, B: 2 },
      lanes: { K1: 0, K2: 1 },
    };
    expect(
      mergeArrangement(
        saved,
        placed({ S: ["A", "B"] }),
        placed({ S: ["B", "A"] }),
        known("P", "K1", "K2", "A", "B"),
      ),
    ).toEqual({
      membership: { P: "S", A: "S", B: "S" },
      rows: { P: 0, B: 1, A: 2 },
      lanes: { K1: 0, K2: 1 },
    });
  });

  it("keeps the lane of a sub-task drawn on its own while its parent is hidden, until it is dragged out", () => {
    // P is hidden, so K is drawn as a top-level task in both models.
    expect(
      mergeArrangement(
        { membership: { P: "S" }, rows: { P: 0, A: 0 }, lanes: { K: 1 } },
        { membership: {}, rows: { A: 0, K: 1 }, lanes: {} },
        { membership: {}, rows: { K: 0, A: 1 }, lanes: {} },
        known("P", "K", "A"),
      ),
    ).toEqual({
      membership: { P: "S" },
      rows: { P: 0, K: 0, A: 1 },
      lanes: { K: 1 },
    });
    // K was in P's box and is dragged out of it: its lane goes, as before.
    expect(
      mergeArrangement(
        { membership: { P: "S" }, rows: { P: 0, H: 0 }, lanes: { K: 0 } },
        { membership: { P: "S" }, rows: { P: 0 }, lanes: { K: 0 } },
        { membership: { P: "S", K: "S" }, rows: { P: 0, K: 1 }, lanes: {} },
        known("P", "K", "H"),
      ),
    ).toEqual({
      membership: { P: "S", K: "S" },
      rows: { P: 0, K: 1, H: 0 },
      lanes: {},
    });
  });

  it("drops tasks Kaneo no longer has, deleted or archived, from all three tables", () => {
    const saved: Arrangement = {
      membership: { A: "S", G: "S", H: "S", B: "S" },
      rows: { A: 0, G: 1, H: 2, B: 3 },
      lanes: { GK: 0 },
    };
    expect(
      mergeArrangement(
        saved,
        placed({ S: ["A", "B"] }),
        placed({ S: ["B", "A"] }),
        known("A", "H", "B"),
      ),
    ).toEqual(placed({ S: ["B", "A", "H"] }));
  });

  it("keeps the Sprint and row of a task with no dates", () => {
    // U1 and U2 have no dates, so the gantt draws neither.
    const saved: Arrangement = {
      membership: { A: "S", U1: "S" },
      rows: { A: 0, U1: 1, U2: 0, B: 1 },
      lanes: {},
    };
    expect(
      mergeArrangement(
        saved,
        placed({ S: ["A"], [NONE]: ["B"] }),
        placed({ S: ["B", "A"] }),
        known("A", "B", "U1", "U2"),
      ),
    ).toEqual(placed({ S: ["B", "A", "U1"], [NONE]: ["U2"] }));
  });

  it("is what the gantt drew when nothing is hidden, even for a task drawn on its own with a saved lane", () => {
    // P is archived, so Kaneo no longer lists it and K is drawn on its own.
    const after: Arrangement = {
      membership: {},
      rows: { K: 0, A: 1 },
      lanes: {},
    };
    expect(
      mergeArrangement(
        { membership: {}, rows: { P: 0, A: 1 }, lanes: { K: 0 } },
        { membership: {}, rows: { A: 0, K: 1 }, lanes: {} },
        after,
        known("A", "K"),
      ),
    ).toBe(after);
  });

  it("keeps a task dropped in at the top of a group above a hidden task there", () => {
    expect(
      mergeArrangement(
        placed({ S: ["H", "A"], T: ["X"] }),
        placed({ S: ["A"], T: ["X"] }),
        placed({ S: ["X", "A"] }),
        known("H", "A", "X"),
      ),
    ).toEqual(placed({ S: ["X", "H", "A"] }));
  });
});
