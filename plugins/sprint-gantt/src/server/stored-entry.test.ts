import { describe, expect, it } from "vite-plus/test";
import type { ChangeEntry } from "../shared/history.js";
import { emptyPlan } from "../shared/plan.js";
import { fromStored } from "./stored-entry.js";

const base: ChangeEntry = {
  id: "1",
  at: "2026-12-15T03:00:00.000Z",
  userId: null,
  reason: "plan",
  tasks: [],
};

describe("fromStored", () => {
  it("reads both whole plans of an older entry as what changed", () => {
    const entry = fromStored({
      ...base,
      plan: {
        before: { order: ["x", "y"] },
        after: { ...emptyPlan(), rev: 4, statusGroups: { qa: "doing" } },
      },
    });
    expect(entry).toEqual({
      ...base,
      planDiff: {
        rows: { x: { from: 0, to: null }, y: { from: 1, to: null } },
        statusGroups: { qa: { from: null, to: "doing" } },
      },
    });
    expect(Object.keys(entry)).not.toContain("plan");
  });

  it("leaves a current entry as it is", () => {
    const current = { ...base, planDiff: { rows: { x: { from: 0, to: 1 } } } };
    expect(fromStored(current)).toEqual(current);
    expect(fromStored(base)).toEqual(base);
  });
});
