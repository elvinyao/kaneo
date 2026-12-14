import type { Holiday, Holidays, HolidaySet } from "../shared/plan.js";
import type { Kaneo } from "./context.js";

// The first prototype kept one list under "holidays"; it holds company days.
const LEGACY_KEY = "holidays";
const setKey = (set: HolidaySet) => `holidays:${set}`;

export function holidayStore(kaneo: Kaneo, workspaceId: string) {
  const storage = kaneo.storage(workspaceId);
  return {
    async read(): Promise<Holidays> {
      const statutory = await storage.get<Holiday[]>(setKey("statutory"));
      const company =
        (await storage.get<Holiday[]>(setKey("company"))) ??
        (await storage.get<Holiday[]>(LEGACY_KEY));
      return { statutory: statutory ?? [], company: company ?? [] };
    },
    async write(set: HolidaySet, holidays: Holiday[]) {
      const sorted = [...holidays].sort((a, b) => a.date.localeCompare(b.date));
      await storage.set(setKey(set), sorted);
      if (set === "company") await storage.delete(LEGACY_KEY);
    },
  };
}
