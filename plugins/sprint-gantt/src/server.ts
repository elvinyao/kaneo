import { defineServer } from "@kaneo/plugin-sdk/server";
import plugin from "./index.js";
import { registerRoutes } from "./server/routes.js";

export default defineServer(plugin, {
  setup(kaneo) {
    registerRoutes(kaneo);
  },
});
