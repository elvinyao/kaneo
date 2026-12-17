import { normalizePlan, type Plan, samePlan } from "../shared/plan.js";
import { diffPlans } from "../shared/plan-diff.js";
import type { Kaneo } from "./context.js";
import { historyStore } from "./history-store.js";
import { withLock } from "./lock.js";

const planKey = (projectId: string) => `plan:${projectId}`;

export type PlanUpdate =
  | { status: "saved"; plan: Plan }
  | { status: "conflict"; plan: Plan }
  | { status: "missing"; plan: Plan };

export function planStore(
  kaneo: Kaneo,
  workspaceId: string,
  userId: string | null,
) {
  const storage = kaneo.storage(workspaceId);
  const read = async (projectId: string) =>
    normalizePlan(await storage.get<Partial<Plan>>(planKey(projectId)));

  return {
    read,

    // `change` returns the next plan, or null when what it changes is gone.
    // Every saved change is also written to the project's history.
    update(
      projectId: string,
      rev: number,
      change: (plan: Plan) => Plan | null,
    ): Promise<PlanUpdate> {
      return withLock(`${workspaceId}:${planKey(projectId)}`, async () => {
        const current = await read(projectId);
        if (current.rev !== rev) return { status: "conflict", plan: current };
        const changed = change(structuredClone(current));
        if (!changed) return { status: "missing", plan: current };
        // Saving what is already there changes nothing and is not logged.
        if (samePlan(changed, current))
          return { status: "saved", plan: current };
        const plan = { ...changed, rev: current.rev + 1 };
        await storage.set(planKey(projectId), plan);
        await historyStore(kaneo, workspaceId, userId).log(projectId, {
          reason: "plan",
          tasks: [],
          planDiff: diffPlans(current, plan),
        });
        return { status: "saved", plan };
      });
    },
  };
}
