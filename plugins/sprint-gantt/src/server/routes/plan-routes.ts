import type { PluginEnv } from "@kaneo/plugin-sdk/server";
import type { Context } from "hono";
import {
  arrangementInput,
  restoreInput,
  sprintInput,
  statusGroupsInput,
  workColorsInput,
} from "../../shared/plan.js";
import type { Kaneo } from "../context.js";
import { historyStore } from "../history-store.js";
import { planStore } from "../plan-store.js";
import { invalid, parse, planResponse } from "./parse.js";

export function registerPlanRoutes(kaneo: Kaneo) {
  const { routes, guard } = kaneo;
  const canRead = guard.project("projectId", { project: ["read"] });
  const canAdmin = guard.project("projectId", {
    workspace: ["manage_settings"],
  });
  // Every route below sits under /projects/:projectId.
  type Ctx = Context<PluginEnv, "/projects/:projectId">;
  const store = (c: Ctx) =>
    planStore(kaneo, c.get("workspaceId"), c.get("userId"));
  const project = (c: Ctx) => c.req.param("projectId");

  routes.get("/projects/:projectId/plan", canRead, async (c) =>
    c.json(await store(c).read(project(c))),
  );

  routes.post("/projects/:projectId/sprints", canAdmin, async (c) => {
    const input = await parse(c, sprintInput);
    if (!input) return invalid(c);
    const { rev, ...fields } = input;
    const sprint = { id: crypto.randomUUID(), ...fields };
    const update = await store(c).update(project(c), rev, (plan) => ({
      ...plan,
      sprints: [...plan.sprints, sprint],
    }));
    return planResponse(c, update, true);
  });

  routes.put("/projects/:projectId/sprints/:sprintId", canAdmin, async (c) => {
    const input = await parse(c, sprintInput);
    if (!input) return invalid(c);
    const { rev, ...fields } = input;
    const id = c.req.param("sprintId");
    const update = await store(c).update(project(c), rev, (plan) =>
      plan.sprints.some((s) => s.id === id)
        ? {
            ...plan,
            sprints: plan.sprints.map((s) =>
              s.id === id ? { id, ...fields } : s,
            ),
          }
        : null,
    );
    return planResponse(c, update);
  });

  routes.delete(
    "/projects/:projectId/sprints/:sprintId",
    canAdmin,
    async (c) => {
      const rev = Number(c.req.query("rev"));
      if (!Number.isInteger(rev)) return invalid(c);
      const id = c.req.param("sprintId");
      const update = await store(c).update(project(c), rev, (plan) =>
        plan.sprints.some((s) => s.id === id)
          ? {
              ...plan,
              sprints: plan.sprints.filter((s) => s.id !== id),
              membership: Object.fromEntries(
                Object.entries(plan.membership).filter(([, sid]) => sid !== id),
              ),
            }
          : null,
      );
      return planResponse(c, update);
    },
  );

  routes.put("/projects/:projectId/arrangement", canAdmin, async (c) => {
    const input = await parse(c, arrangementInput);
    if (!input) return invalid(c);
    const { rev, ...arrangement } = input;
    const update = await store(c).update(project(c), rev, (plan) => {
      const sprints = new Set(plan.sprints.map((s) => s.id));
      const known = Object.values(arrangement.membership).every((id) =>
        sprints.has(id),
      );
      return known ? { ...plan, ...arrangement } : null;
    });
    return planResponse(c, update);
  });

  routes.put("/projects/:projectId/status-groups", canAdmin, async (c) => {
    const input = await parse(c, statusGroupsInput);
    if (!input) return invalid(c);
    const update = await store(c).update(project(c), input.rev, (plan) => ({
      ...plan,
      statusGroups: input.groups,
    }));
    return planResponse(c, update);
  });

  routes.put("/projects/:projectId/work-colors", canAdmin, async (c) => {
    const input = await parse(c, workColorsInput);
    if (!input) return invalid(c);
    const update = await store(c).update(project(c), input.rev, (plan) => ({
      ...plan,
      workColors: input.colors,
    }));
    return planResponse(c, update);
  });

  // Sprints and where each task sits come back from a version; the status
  // mapping and colours are configuration and stay as they are now.
  routes.post("/projects/:projectId/plan/restore", canAdmin, async (c) => {
    const input = await parse(c, restoreInput);
    if (!input) return invalid(c);
    const history = historyStore(kaneo, c.get("workspaceId"), c.get("userId"));
    const version = await history.version(project(c), input.versionId);
    if (!version) return c.json({ error: "not found" }, 404);
    const update = await store(c).update(project(c), input.rev, (plan) => ({
      ...plan,
      sprints: version.plan.sprints,
      membership: version.plan.membership,
      rows: version.plan.rows,
      lanes: version.plan.lanes,
    }));
    return planResponse(c, update);
  });
}
