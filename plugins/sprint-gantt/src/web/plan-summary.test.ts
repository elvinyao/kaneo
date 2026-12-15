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

  it("tells moves into Sprints from rows or lanes changing", () => {
    const a = { ...emptyPlan(), sprints: [s1], rows: { x: 0, y: 1 } };
    expect(
      planSummary(a, { ...a, membership: { x: "1" }, rows: { x: 1, y: 0 } }),
    ).toEqual([{ key: "moved", count: 1 }]);
    expect(planSummary(a, { ...a, rows: { x: 1, y: 0 } })).toEqual([
      { key: "rows" },
    ]);
    expect(planSummary(a, { ...a, lanes: { k: 1 } })).toEqual([
      { key: "rows" },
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

  it("notes changed 作業 colours", () => {
    const after = { ...emptyPlan(), workColors: { 調査: "#123456" } };
    expect(planSummary(emptyPlan(), after)).toEqual([{ key: "workColors" }]);
  });
});
