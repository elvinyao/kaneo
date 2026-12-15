import type { Kaneo } from "../context.js";
import { registerColorRoutes } from "./color-routes.js";
import { registerHistoryRoutes } from "./history-routes.js";
import { registerHolidayRoutes } from "./holiday-routes.js";
import { registerPlanRoutes } from "./plan-routes.js";

export function registerRoutes(kaneo: Kaneo) {
  registerPlanRoutes(kaneo);
  registerHolidayRoutes(kaneo);
  registerHistoryRoutes(kaneo);
  registerColorRoutes(kaneo);
}
