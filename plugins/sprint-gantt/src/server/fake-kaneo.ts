// Test double for the plugin server context: in-memory storage, guards that
// read the caller's role from a header, and a way to send events.
import type {
  PermissionRequirement,
  PluginEnv,
  PluginStorage,
} from "@kaneo/plugin-sdk/server";
import type { PluginEvent } from "@kaneo/plugin-sdk";
import { Hono, type MiddlewareHandler } from "hono";
import type { Kaneo } from "./context.js";

export const WORKSPACE = "ws1";

const ROLES = {
  viewer: ["workspace:read", "project:read", "task:read"],
  member: ["workspace:read", "project:read", "task:read", "task:update"],
  owner: [
    "workspace:read",
    "workspace:manage_settings",
    "project:read",
    "task:read",
    "task:update",
  ],
};
export type Role = keyof typeof ROLES;

export type ListCall = { workspaceId: string; prefix?: string; limit?: number };

// Kaneo's storage (apps/api/src/plugin-host/context/storage.ts): list returns
// keys in ascending order, 100 by default and at most 1000, with no cursor.
const clampLimit = (limit: number | undefined) =>
  limit === undefined || !Number.isFinite(limit)
    ? 100
    : Math.min(Math.max(Math.trunc(limit), 1), 1000);

function memoryStorage(
  data: Map<string, string>,
  workspaceId: string,
  lists: ListCall[],
) {
  const prefixed = (key: string) => `${workspaceId}\u0000${key}`;
  const storage: PluginStorage = {
    async get<T>(key: string) {
      const raw = data.get(prefixed(key));
      return raw === undefined ? undefined : (JSON.parse(raw) as T);
    },
    async set(key, value) {
      data.set(prefixed(key), JSON.stringify(value));
    },
    async delete(key) {
      data.delete(prefixed(key));
    },
    async list<T>(options: { prefix?: string; limit?: number } = {}) {
      lists.push({ workspaceId, ...options });
      const prefix = options.prefix ?? "";
      return [...data.entries()]
        .filter(([k]) => k.startsWith(prefixed(prefix)))
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .slice(0, clampLimit(options.limit))
        .map(([k, v]) => ({
          key: k.slice(workspaceId.length + 1),
          value: JSON.parse(v) as T,
          updatedAt: new Date().toISOString(),
        }));
    },
  };
  return storage;
}

export function fakeKaneo() {
  const data = new Map<string, string>();
  const lists: ListCall[] = [];
  const handlers: ((event: PluginEvent) => unknown)[] = [];
  const routes = new Hono<PluginEnv>();

  const guard =
    (permissions?: PermissionRequirement): MiddlewareHandler<PluginEnv> =>
    async (c, next) => {
      const role = c.req.header("x-role") as Role | undefined;
      if (!role) return c.json({ error: "unauthorized" }, 401);
      const need = Object.entries(permissions ?? {}).flatMap(([scope, list]) =>
        (list ?? []).map((p) => `${scope}:${p}`),
      );
      if (!need.every((p) => ROLES[role].includes(p))) {
        return c.json({ error: "forbidden" }, 403);
      }
      c.set("userId", `user-${role}`);
      c.set("workspaceId", WORKSPACE);
      await next();
    };

  const kaneo = {
    plugin: { id: "sprint-gantt", version: "test" },
    options: {},
    log: { info() {}, warn() {}, error() {} },
    routes,
    webhooks: new Hono(),
    guard: {
      workspace: (_param?: string, p?: PermissionRequirement) => guard(p),
      project: (_param?: string, p?: PermissionRequirement) => guard(p),
      task: (_param?: string, p?: PermissionRequirement) => guard(p),
    },
    on(_event: string, handler: (event: PluginEvent) => unknown) {
      handlers.push(handler);
    },
    storage: (workspaceId: string) => memoryStorage(data, workspaceId, lists),
    settings: async () => ({}),
    enabledWorkspaces: async () => [WORKSPACE],
    schedule() {},
  } as unknown as Kaneo;

  return {
    kaneo,
    storage: kaneo.storage(WORKSPACE),
    // Every storage list call, in order, for tests that count them.
    lists,
    async emit(event: PluginEvent) {
      for (const handler of handlers) await handler(event);
    },
    async call(
      role: Role | null,
      method: string,
      path: string,
      body?: unknown,
    ) {
      const res = await routes.request(path, {
        method,
        headers: {
          "content-type": "application/json",
          ...(role ? { "x-role": role } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    },
  };
}
