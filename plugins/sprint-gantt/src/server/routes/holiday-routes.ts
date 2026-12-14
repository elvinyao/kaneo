import {
  HOLIDAY_SETS,
  type HolidaySet,
  holidaysInput,
} from "../../shared/plan.js";
import type { Kaneo } from "../context.js";
import { holidayStore } from "../holiday-store.js";
import { invalid, parse } from "./parse.js";

const isSet = (value: string | undefined): value is HolidaySet =>
  (HOLIDAY_SETS as readonly string[]).includes(value ?? "");

export function registerHolidayRoutes(kaneo: Kaneo) {
  const { routes, guard } = kaneo;

  routes.get(
    "/workspaces/:workspaceId/holidays",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => c.json(await holidayStore(kaneo, c.get("workspaceId")).read()),
  );

  routes.put(
    "/workspaces/:workspaceId/holidays/:set",
    guard.workspace("workspaceId", { workspace: ["manage_settings"] }),
    async (c) => {
      const set = c.req.param("set");
      if (!isSet(set)) return c.json({ error: "not found" }, 404);
      const input = await parse(c, holidaysInput);
      if (!input) return invalid(c);
      const store = holidayStore(kaneo, c.get("workspaceId"));
      await store.write(set, input.holidays);
      return c.json(await store.read());
    },
  );
}
