import type { Context } from "hono";
import type { ZodType } from "zod";
import {
  holidaysInput,
  membershipInput,
  orderInput,
  sprintInput,
} from "../shared/plan.js";
import type { Kaneo } from "./context.js";
import { planStore } from "./plan-store.js";

async function parse<T>(c: Context, schema: ZodType<T>) {
  const body = schema.safeParse(await c.req.json().catch(() => null));
  return body.success ? body.data : null;
}

export function registerRoutes(kaneo: Kaneo) {
  const { routes, guard } = kaneo;
  const canRead = guard.project("projectId", { project: ["read"] });
  const canEdit = guard.project("projectId", { task: ["update"] });

  routes.get("/projects/:projectId/plan", canRead, async (c) =>
    c.json(
      await planStore(kaneo, c.get("workspaceId")).read(
        c.req.param("projectId"),
      ),
    ),
  );

  routes.post("/projects/:projectId/sprints", canEdit, async (c) => {
    const input = await parse(c, sprintInput);
    if (!input) return c.json({ error: "invalid sprint" }, 400);
    const sprint = { id: crypto.randomUUID(), ...input };
    await planStore(kaneo, c.get("workspaceId")).update(
      c.req.param("projectId"),
      (plan) => ({
        ...plan,
        sprints: [...plan.sprints, sprint],
      }),
    );
    return c.json(sprint, 201);
  });

  routes.put("/projects/:projectId/sprints/:sprintId", canEdit, async (c) => {
    const input = await parse(c, sprintInput);
    if (!input) return c.json({ error: "invalid sprint" }, 400);
    const id = c.req.param("sprintId");
    const plan = await planStore(kaneo, c.get("workspaceId")).update(
      c.req.param("projectId"),
      (p) => ({
        ...p,
        sprints: p.sprints.map((s) => (s.id === id ? { id, ...input } : s)),
      }),
    );
    const sprint = plan.sprints.find((s) => s.id === id);
    return sprint ? c.json(sprint) : c.json({ error: "not found" }, 404);
  });

  routes.delete(
    "/projects/:projectId/sprints/:sprintId",
    canEdit,
    async (c) => {
      const id = c.req.param("sprintId");
      await planStore(kaneo, c.get("workspaceId")).update(
        c.req.param("projectId"),
        (p) => ({
          ...p,
          sprints: p.sprints.filter((s) => s.id !== id),
          membership: Object.fromEntries(
            Object.entries(p.membership).filter(([, sid]) => sid !== id),
          ),
        }),
      );
      return c.body(null, 204);
    },
  );

  routes.put(
    "/projects/:projectId/membership/:taskId",
    guard.task("taskId", { task: ["update"] }, { projectParam: "projectId" }),
    async (c) => {
      const input = await parse(c, membershipInput);
      if (!input) return c.json({ error: "invalid membership" }, 400);
      const taskId = c.req.param("taskId");
      await planStore(kaneo, c.get("workspaceId")).update(
        c.req.param("projectId"),
        (p) => {
          const membership = { ...p.membership };
          if (
            input.sprintId &&
            p.sprints.some((s) => s.id === input.sprintId)
          ) {
            membership[taskId] = input.sprintId;
          } else {
            delete membership[taskId];
          }
          return { ...p, membership };
        },
      );
      return c.json({ taskId, sprintId: input.sprintId });
    },
  );

  routes.put("/projects/:projectId/order", canEdit, async (c) => {
    const input = await parse(c, orderInput);
    if (!input) return c.json({ error: "invalid order" }, 400);
    await planStore(kaneo, c.get("workspaceId")).update(
      c.req.param("projectId"),
      (p) => ({
        ...p,
        order: input.order,
      }),
    );
    return c.json(input);
  });

  routes.get(
    "/workspaces/:workspaceId/holidays",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) =>
      c.json({
        holidays: await planStore(kaneo, c.get("workspaceId")).holidays(),
      }),
  );

  routes.put(
    "/workspaces/:workspaceId/holidays",
    guard.workspace("workspaceId", { workspace: ["manage_settings"] }),
    async (c) => {
      const input = await parse(c, holidaysInput);
      if (!input) return c.json({ error: "invalid holidays" }, 400);
      await planStore(kaneo, c.get("workspaceId")).setHolidays(input.holidays);
      return c.json(input);
    },
  );
}
