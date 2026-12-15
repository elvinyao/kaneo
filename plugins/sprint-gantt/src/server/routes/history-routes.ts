import type { PluginEnv } from "@kaneo/plugin-sdk/server";
import type { Context } from "hono";
import {
  changeInput,
  namedVersionInput,
  snapshotInput,
} from "../../shared/history.js";
import { isoDay } from "../../shared/plan.js";
import type { Kaneo } from "../context.js";
import { historyStore } from "../history-store.js";
import { planStore } from "../plan-store.js";
import { invalid, parse } from "./parse.js";

// Kaneo's server API gives plugins no task reads, so the browser, which has
// the tasks, sends the task side of changes and snapshots; the plan side is
// read here.
export function registerHistoryRoutes(kaneo: Kaneo) {
  const { routes, guard } = kaneo;
  const canRead = guard.project("projectId", { project: ["read"] });
  const canEdit = guard.project("projectId", { task: ["update"] });
  const canAdmin = guard.project("projectId", {
    workspace: ["manage_settings"],
  });
  // Every route below sits under /projects/:projectId.
  type Ctx = Context<PluginEnv, "/projects/:projectId">;
  const history = (c: Ctx) =>
    historyStore(kaneo, c.get("workspaceId"), c.get("userId"));
  const project = (c: Ctx) => c.req.param("projectId");

  routes.get("/projects/:projectId/history", canRead, async (c) =>
    c.json(await history(c).days(project(c))),
  );

  routes.get("/projects/:projectId/history/:day", canRead, async (c) => {
    const day = c.req.param("day");
    if (!isoDay.safeParse(day).success) return invalid(c);
    return c.json(await history(c).entries(project(c), day));
  });

  routes.post("/projects/:projectId/history", canEdit, async (c) => {
    const input = await parse(c, changeInput);
    if (!input || input.reason === "dueDate" || input.reason === "plan") {
      return invalid(c);
    }
    return c.json(await history(c).log(project(c), input), 201);
  });

  routes.get("/projects/:projectId/versions", canRead, async (c) =>
    c.json(await history(c).versions(project(c))),
  );

  routes.get("/projects/:projectId/versions/:versionId", canRead, async (c) => {
    const version = await history(c).version(
      project(c),
      c.req.param("versionId"),
    );
    return version ? c.json(version) : c.json({ error: "not found" }, 404);
  });

  // Called when someone opens the gantt; only the first call of a day saves.
  routes.put("/projects/:projectId/versions/daily", canEdit, async (c) => {
    const input = await parse(c, snapshotInput);
    if (!input) return invalid(c);
    const plan = await planStore(kaneo, c.get("workspaceId"), null).read(
      project(c),
    );
    const meta = await history(c).saveVersion(project(c), {
      name: null,
      tasks: input.tasks,
      parents: input.parents,
      plan,
    });
    return c.json({ created: meta !== null });
  });

  routes.post("/projects/:projectId/versions", canAdmin, async (c) => {
    const input = await parse(c, namedVersionInput);
    if (!input) return invalid(c);
    const plan = await planStore(kaneo, c.get("workspaceId"), null).read(
      project(c),
    );
    const meta = await history(c).saveVersion(project(c), {
      name: input.name,
      tasks: input.tasks,
      parents: input.parents,
      plan,
    });
    return c.json(meta, 201);
  });
}
