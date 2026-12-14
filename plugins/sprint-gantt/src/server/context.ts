import type { PluginOptions } from "@kaneo/plugin-sdk";
import type { ServerContext } from "@kaneo/plugin-sdk/server";
import type plugin from "../index.js";

// No workspace settings yet: holidays and Sprints live in plugin storage.
export type Kaneo = ServerContext<
  PluginOptions<typeof plugin>,
  Record<string, never>
>;
