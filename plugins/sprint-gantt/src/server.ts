import { defineServer } from "@kaneo/plugin-sdk/server";
import plugin from "./index.js";
import { logDueDateChanges } from "./server/due-date-log.js";
import { registerRoutes } from "./server/routes/index.js";

export default defineServer(plugin, {
  setup(kaneo) {
    registerRoutes(kaneo);
    logDueDateChanges(kaneo);
  },
});
