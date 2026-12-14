import type { Context } from "hono";
import type { ZodType } from "zod";
import type { PlanUpdate } from "../plan-store.js";

export async function parse<T>(c: Context, schema: ZodType<T>) {
  const body = schema.safeParse(await c.req.json().catch(() => null));
  return body.success ? body.data : null;
}

export const invalid = (c: Context) => c.json({ error: "invalid body" }, 400);

// A conflict returns the current plan, so the client can redraw from it.
export function planResponse(c: Context, update: PlanUpdate, created = false) {
  switch (update.status) {
    case "saved":
      return c.json(update.plan, created ? 201 : 200);
    case "conflict":
      return c.json({ error: "plan changed", plan: update.plan }, 409);
    case "missing":
      return c.json({ error: "not found" }, 404);
  }
}
