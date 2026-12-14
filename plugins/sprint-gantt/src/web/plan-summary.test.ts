import { describe, expect, it } from "vite-plus/test";
import { emptyPlan } from "../shared/plan.js";
import { planSummary } from "./plan-summary.js";

const s1 = { id: "1", name: "S1", start: "2026-12-01", end: "2027-01-31" };

describe("planSummary", () => {
  it("names added, changed and removed Sprints", () => {
    const before = { ...emptyPlan(), sprints: [s1] };
    expect(planSummary(emptyPlan(), before)).toEqual([
      { key: "sprintAdded", name: "S1" },
    ]);
    const longer = { ...before, sprints: [{ ...s1, end: "2027-02-28" }] };
    expect(planSummary(before, longer)).toEqual([
      {
        key: "sprintChanged",
        name: "S1",
        from: "S1 12/1–1/31",
        to: "S1 12/1–2/28",
      },
    ]);
    const member = { ...before, membership: { t: "1" } };
    expect(planSummary(member, emptyPlan())).toEqual([
      { key: "sprintRemoved", name: "S1" },
    ]);
  });

  it("tells moves into Sprints from plain reordering", () => {
    const a = { ...emptyPlan(), sprints: [s1], order: ["x", "y"] };
    expect(
      planSummary(a, { ...a, membership: { x: "1" }, order: ["y", "x"] }),
    ).toEqual([{ key: "moved", count: 1 }]);
    expect(planSummary(a, { ...a, order: ["y", "x"] })).toEqual([
      { key: "order" },
    ]);
  });
});

describe("planSummary for status colours", () => {
  it("notes a changed status mapping", () => {
    const after = {
      ...emptyPlan(),
      statusGroups: { review: "doing" as const },
    };
    expect(planSummary(emptyPlan(), after)).toEqual([{ key: "statusGroups" }]);
  });
});
