import { describe, expect, it } from "vite-plus/test";
import { emptyPlan, type Plan, type Sprint } from "./plan.js";
import {
  diffPlans,
  isEmptyPlanDiff,
  mergePlanDiffs,
  type PlanDiff,
} from "./plan-diff.js";

const s1: Sprint = {
  id: "s1",
  name: "S1",
  start: "2026-12-01",
  end: "2026-12-14",
};
const s2: Sprint = {
  id: "s2",
  name: "S2",
  start: "2026-12-15",
  end: "2026-12-28",
};
const plan = (fields: Partial<Plan>): Plan => ({ ...emptyPlan(), ...fields });

describe("diffPlans", () => {
  it("finds nothing between plans that differ only in rev and key order", () => {
    const a = plan({
      rev: 3,
      rows: { a: 0, b: 1 },
      workColors: { x: "#ff0000" },
    });
    const b = plan({
      rev: 4,
      workColors: { x: "#ff0000" },
      rows: { b: 1, a: 0 },
    });
    const diff = diffPlans(a, b);
    expect(diff).toEqual({});
    expect(isEmptyPlanDiff(diff)).toBe(true);
  });

  it("keeps only the keys that changed, and only the parts that have any", () => {
    const before = plan({ rows: { a: 0, b: 1, c: 2 }, lanes: { k: 0 } });
    const after = plan({ rows: { a: 0, b: 2, c: 1 }, lanes: { k: 0 } });
    expect(diffPlans(before, after)).toEqual({
      rows: { b: { from: 1, to: 2 }, c: { from: 2, to: 1 } },
    });
  });

  it("writes a key that appears or disappears as null on the missing side", () => {
    const before = plan({ membership: { a: "s1", b: "s1" }, lanes: { k: 1 } });
    const after = plan({ membership: { a: "s1", c: "s2" }, lanes: {} });
    expect(diffPlans(before, after)).toEqual({
      membership: { b: { from: "s1", to: null }, c: { from: null, to: "s2" } },
      lanes: { k: { from: 1, to: null } },
    });
  });

  it("compares Sprints by id and keeps the whole Sprint on each side", () => {
    const renamed = { ...s1, name: "Sprint 1" };
    const s3 = { ...s2, id: "s3", name: "S3" };
    expect(
      diffPlans(plan({ sprints: [s1, s2] }), plan({ sprints: [renamed, s3] })),
    ).toEqual({
      sprints: {
        s1: { from: s1, to: renamed },
        s2: { from: s2, to: null },
        s3: { from: null, to: s3 },
      },
    });
    expect(
      diffPlans(
        plan({ sprints: [s1, s2] }),
        plan({ sprints: [{ ...s1 }, s2] }),
      ),
    ).toEqual({});
  });

  it("covers status groups and work colours", () => {
    const before = plan({
      statusGroups: { review: "doing" },
      workColors: { dev: "#ff0000" },
    });
    const after = plan({
      statusGroups: { review: "done", qa: "doing" },
      workColors: {},
    });
    expect(diffPlans(before, after)).toEqual({
      statusGroups: {
        review: { from: "doing", to: "done" },
        qa: { from: null, to: "doing" },
      },
      workColors: { dev: { from: "#ff0000", to: null } },
    });
  });
});

describe("mergePlanDiffs", () => {
  const p0 = plan({
    sprints: [s1],
    membership: { a: "s1" },
    rows: { a: 0, b: 1 },
    statusGroups: { review: "doing" },
  });
  const p1 = plan({
    sprints: [s1, s2],
    membership: { a: "s2" },
    rows: { a: 1, b: 0 },
    statusGroups: { review: "doing" },
  });
  const p2 = plan({
    sprints: [{ ...s1, end: "2026-12-13" }, s2],
    membership: { a: "s2", b: "s1" },
    rows: { a: 0, b: 1 },
    lanes: { k: 0 },
    statusGroups: { review: "done" },
  });
  const p3 = plan({
    sprints: [{ ...s1, end: "2026-12-13" }],
    membership: { b: "s1" },
    rows: { a: 0, b: 1 },
    lanes: { k: 0 },
    statusGroups: { review: "done" },
    workColors: { dev: "#00ff00" },
  });

  it("gives what the first entry started from and the last one left", () => {
    const merged = mergePlanDiffs([
      diffPlans(p0, p1),
      diffPlans(p1, p2),
      diffPlans(p2, p3),
    ]);
    expect(merged).toEqual(diffPlans(p0, p3));
    expect(merged.rows).toBeUndefined();
    expect(merged.sprints).toEqual({
      s1: { from: s1, to: { ...s1, end: "2026-12-13" } },
    });
    expect(merged.membership).toEqual({
      a: { from: "s1", to: null },
      b: { from: null, to: "s1" },
    });
  });

  it("drops what ended where it started, down to nothing", () => {
    const merged = mergePlanDiffs([diffPlans(p0, p2), diffPlans(p2, p0)]);
    expect(merged).toEqual({});
    expect(isEmptyPlanDiff(merged)).toBe(true);
  });

  it("returns nothing for no diffs and the diff itself for one", () => {
    expect(mergePlanDiffs([])).toEqual({});
    const one: PlanDiff = { rows: { a: { from: 0, to: 1 } } };
    expect(mergePlanDiffs([one])).toEqual(one);
  });
});

describe("isEmptyPlanDiff", () => {
  it("is false once any part holds a change, and true for empty parts", () => {
    expect(isEmptyPlanDiff({ lanes: { k: { from: null, to: 0 } } })).toBe(
      false,
    );
    expect(isEmptyPlanDiff({ rows: {}, sprints: {} })).toBe(true);
  });
});
