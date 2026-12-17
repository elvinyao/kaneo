import { describe, expect, it } from "vite-plus/test";
import { emptyPlan, type Plan } from "../shared/plan.js";
import { diffPlans } from "../shared/plan-diff.js";
import { planSummary as summaryOf } from "./plan-summary.js";

const s1 = { id: "1", name: "S1", start: "2026-12-01", end: "2027-01-31" };
// What a change from one plan to the other is logged and summed up as.
const planSummary = (before: Plan, after: Plan) =>
  summaryOf(diffPlans(before, after));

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

  it("lists added and changed Sprints by date, then removed ones", () => {
    const s2 = { ...s1, id: "2", name: "S2", start: "2027-02-01" };
    const s3 = { ...s1, id: "3", name: "S3", start: "2026-11-01" };
    const before = { ...emptyPlan(), sprints: [s1, s2] };
    const after = { ...emptyPlan(), sprints: [{ ...s2, name: "T2" }, s3] };
    expect(planSummary(before, after).map((l) => l.key)).toEqual([
      "sprintAdded",
      "sprintChanged",
      "sprintRemoved",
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
