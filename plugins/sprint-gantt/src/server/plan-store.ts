import { emptyPlan, type Holiday, type Plan } from "../shared/plan.js";
import type { Kaneo } from "./context.js";

const planKey = (projectId: string) => `plan:${projectId}`;
const HOLIDAYS_KEY = "holidays";

// Read-modify-write without a lock: fine for a small team, revisit before
// several editors change the same project's plan at once.
export function planStore(kaneo: Kaneo, workspaceId: string) {
  const storage = kaneo.storage(workspaceId);
  return {
    async read(projectId: string): Promise<Plan> {
      return (await storage.get<Plan>(planKey(projectId))) ?? emptyPlan();
    },
    async update(projectId: string, change: (plan: Plan) => Plan) {
      const next = change(await this.read(projectId));
      await storage.set(planKey(projectId), next);
      return next;
    },
    async holidays(): Promise<Holiday[]> {
      return (await storage.get<Holiday[]>(HOLIDAYS_KEY)) ?? [];
    },
    async setHolidays(holidays: Holiday[]) {
      await storage.set(HOLIDAYS_KEY, holidays);
    },
  };
}
