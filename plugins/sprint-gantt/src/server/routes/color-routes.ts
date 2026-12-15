import { personalColorInput } from "../../shared/plan.js";
import type { Kaneo } from "../context.js";
import { invalid, parse } from "./parse.js";

// One key per person, so two people saving at once never overwrite each other.
const PREFIX = "color:";

// Each person's colour, drawn as the line at the start of their bars.
export function registerColorRoutes(kaneo: Kaneo) {
  const { routes, guard } = kaneo;
  const storage = (workspaceId: string) => kaneo.storage(workspaceId);
  const save = async (workspaceId: string, userId: string, color: string) => {
    await storage(workspaceId).set(`${PREFIX}${userId}`, color.toLowerCase());
  };

  routes.get(
    "/workspaces/:workspaceId/colors",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const entries = await storage(c.get("workspaceId")).list<string>({
        prefix: PREFIX,
        limit: 1000,
      });
      return c.json(
        Object.fromEntries(
          entries.map((e) => [e.key.slice(PREFIX.length), e.value]),
        ),
      );
    },
  );

  // Registered before /:userId, which would otherwise match "me".
  routes.put(
    "/workspaces/:workspaceId/colors/me",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const input = await parse(c, personalColorInput);
      if (!input) return invalid(c);
      // The guard above has signed the person in.
      const userId = String(c.get("userId"));
      await save(c.get("workspaceId"), userId, input.color);
      return c.json({ userId, color: input.color.toLowerCase() });
    },
  );

  routes.put(
    "/workspaces/:workspaceId/colors/:userId",
    guard.workspace("workspaceId", { workspace: ["manage_settings"] }),
    async (c) => {
      const input = await parse(c, personalColorInput);
      if (!input) return invalid(c);
      const userId = c.req.param("userId");
      await save(c.get("workspaceId"), userId, input.color);
      return c.json({ userId, color: input.color.toLowerCase() });
    },
  );
}
