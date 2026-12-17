import type { ChangeEntry } from "../shared/history.js";
import { normalizePlan, type StoredPlan } from "../shared/plan.js";
import { diffPlans } from "../shared/plan-diff.js";

// A change entry as stored. Plan entries logged before plan diffs existed
// hold both whole plans instead.
export type StoredEntry = ChangeEntry & {
  plan?: { before: StoredPlan; after: StoredPlan };
};

// Reads an older entry as the change between its two plans; storage is left
// as it is.
export function fromStored({ plan, ...entry }: StoredEntry): ChangeEntry {
  return plan
    ? {
        ...entry,
        planDiff: diffPlans(
          normalizePlan(plan.before),
          normalizePlan(plan.after),
        ),
      }
    : entry;
}
