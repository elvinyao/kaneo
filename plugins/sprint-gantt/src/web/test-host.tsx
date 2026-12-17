// A stand-in for Kaneo's web app: the real SDK hooks read this host object.
// The plugin's own API goes to the real plugin routes over the fake server,
// and Kaneo's REST API is a small in-memory table.
import type {
  ApiClient,
  PluginProjectColumn,
  PluginTask,
  TaskChanges,
} from "@kaneo/plugin-sdk/web";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { useMemo, useSyncExternalStore } from "react";
import { type Mock, vi } from "vite-plus/test";
import { fakeKaneo, type Role, WORKSPACE } from "../server/fake-kaneo.js";
import { registerRoutes } from "../server/routes/index.js";
import type { Relation } from "./model.js";
import { translations } from "./translations.js";
import { KIND_FIELD, WORK_FIELD } from "./use-gantt-data.js";

export const PROJECT = "p1";
export { WORKSPACE };

export const COLUMNS: PluginProjectColumn[] = [
  { id: "c1", name: "To do", slug: "to-do", isFinal: false },
  { id: "c2", name: "In progress", slug: "in-progress", isFinal: false },
  { id: "c3", name: "Done", slug: "done", isFinal: true },
];

// Kaneo stores a picked day as Tokyo midnight, 15:00 UTC the day before.
export const iso = (ymd: string): string =>
  new Date(Date.parse(`${ymd}T00:00:00+09:00`)).toISOString();

export function task(
  id: string,
  start: string | null,
  end: string | null,
  more: Partial<PluginTask> = {},
): PluginTask {
  return {
    id,
    projectId: PROJECT,
    number: null,
    title: id,
    description: null,
    status: "to-do",
    priority: null,
    assigneeId: null,
    assigneeName: null,
    startDate: start && iso(start),
    dueDate: end && iso(end),
    ...more,
  };
}

export const subtask = (parent: string, kid: string): Relation => ({
  id: `rel:${parent}:${kid}`,
  sourceTaskId: parent,
  targetTaskId: kid,
  relationType: "subtask",
});

function translate(key: string, options?: Record<string, unknown>) {
  const text = key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      translations["en-US"],
    );
  if (typeof text !== "string") return key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(options?.[name] ?? ""),
  );
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

type Options = {
  role?: Role;
  // The current user has not loaded yet.
  signedOut?: boolean;
  // Kaneo has not loaded the project yet.
  projectLoading?: boolean;
  tasks?: PluginTask[];
  relations?: Relation[];
  // 種別 per task; the field exists only when this is given.
  kinds?: Record<string, string>;
  kindOptions?: string[];
  // 作業 per task, and the field's options; the field exists only when the
  // options are given.
  works?: Record<string, string>;
  workOptions?: string[];
  columns?: PluginProjectColumn[];
  members?: { id: string; name: string }[];
  // Tasks Kaneo's toolbar filters hide: left out of `tasks`, still in
  // `allTasks`.
  hidden?: string[];
};

export type Host = {
  server: ReturnType<typeof fakeKaneo>;
  toast: Record<"success" | "error" | "info", Mock<(message: string) => void>>;
  openTask: Mock<(taskId: string) => void>;
  updateTask: Mock<(id: string, changes: TaskChanges) => Promise<void>>;
  relations: Relation[];
  // 種別 and 作業 per task, including tasks created in the test.
  kinds: Map<string, string>;
  works: Map<string, string>;
  projectView: { isLoading: boolean; error: Error | null };
  tasks(): PluginTask[];
  // Sets the tasks the filters hide, as when someone changes the filters
  // with the gantt open; an empty list clears them.
  hide(ids: string[]): void;
  fail(key: string): void;
  heal(key: string): void;
};

export function fakeHost(options: Options = {}): Host {
  const server = fakeKaneo();
  registerRoutes(server.kaneo);
  const role = options.role ?? "owner";
  const relations = [...(options.relations ?? [])];
  const kinds = new Map(Object.entries(options.kinds ?? {}));
  const works = new Map(Object.entries(options.works ?? {}));
  // "METHOD path" of Kaneo or plugin calls, or "update:<taskId>", that fail.
  const failing = new Set<string>();
  const failed = (key: string) => {
    if (failing.has(key)) throw new HttpError(500);
  };

  // Kaneo's tasks and what its filters hide, one snapshot for the view.
  let store = {
    tasks: options.tasks ?? [],
    hidden: new Set(options.hidden ?? []),
  };
  const listeners = new Set<() => void>();
  const setStore = (next: Partial<typeof store>) => {
    store = { ...store, ...next };
    for (const listener of listeners) listener();
  };
  const setTasks = (next: PluginTask[]) => setStore({ tasks: next });
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const pluginCall =
    (method: string) =>
    async <T,>(path: string, body?: unknown): Promise<T> => {
      failed(`${method} ${path}`);
      const r = await server.call(role, method, path, body);
      if (r.status >= 400) throw new HttpError(r.status);
      return r.body as T;
    };
  const pluginApi: ApiClient = {
    get: pluginCall("GET"),
    post: pluginCall("POST"),
    put: pluginCall("PUT"),
    patch: pluginCall("PATCH"),
    delete: pluginCall("DELETE"),
  };

  let created = 0;
  const kaneoCall =
    (method: string) =>
    async <T,>(path: string, body?: unknown): Promise<T> => {
      failed(`${method} ${path}`);
      const route = `${method} ${path}`;
      const input = body as Record<string, unknown>;
      const reply = (value: unknown) => value as T;
      if (route === `GET /task-relation/project/${PROJECT}`)
        return reply(relations);
      if (route === `GET /custom-field/project/${PROJECT}`)
        return reply([
          ...(options.kinds || options.kindOptions
            ? [{ id: "kind", name: KIND_FIELD, options: options.kindOptions }]
            : []),
          ...(options.workOptions
            ? [{ id: "work", name: WORK_FIELD, options: options.workOptions }]
            : []),
        ]);
      if (route === `GET /custom-field/project/${PROJECT}/values`)
        return reply([
          ...[...kinds].map(([taskId, value]) => ({
            taskId,
            fieldId: "kind",
            value,
          })),
          ...[...works].map(([taskId, value]) => ({
            taskId,
            fieldId: "work",
            value,
          })),
        ]);
      if (route === `GET /workspace/${WORKSPACE}/capabilities`)
        return reply({
          updateTasks: role === "member" || role === "owner",
          manageSettings: role === "owner",
        });
      if (route === `GET /workspace/${WORKSPACE}/members`)
        return reply(options.members ?? []);
      if (route === `POST /task/${PROJECT}`) {
        created += 1;
        const id = `new-${created}`;
        const fields = input.customFields as
          | { fieldId: string; value: string }[]
          | undefined;
        for (const f of fields ?? [])
          (f.fieldId === "work" ? works : kinds).set(id, f.value);
        setTasks([
          ...store.tasks,
          {
            ...task(id, null, null),
            title: String(input.title),
            status: String(input.status),
            startDate: String(input.startDate),
            dueDate: String(input.dueDate),
            assigneeId: (input.userId as string | undefined) ?? null,
          },
        ]);
        return reply({ id, title: input.title });
      }
      if (method === "PUT" && path.startsWith("/task/status/")) {
        const id = path.slice("/task/status/".length);
        const found = store.tasks.find((t) => t.id === id);
        if (!found) throw new HttpError(404);
        const status = String(input.status);
        setTasks(store.tasks.map((t) => (t.id === id ? { ...t, status } : t)));
        return reply({ ...found, status });
      }
      if (route === "POST /task-relation") {
        const link = {
          id: `rel:${String(input.sourceTaskId)}:${String(input.targetTaskId)}`,
          ...input,
        } as Relation;
        relations.push(link);
        return reply(link);
      }
      if (method === "DELETE" && path.startsWith("/task-relation/")) {
        const at = relations.findIndex(
          (r) => r.id === path.slice("/task-relation/".length),
        );
        if (at < 0) throw new HttpError(404);
        return reply(relations.splice(at, 1)[0]);
      }
      if (route === "PUT /custom-field/value") {
        const { taskId, fieldId, value } = input as Record<string, string>;
        (fieldId === "work" ? works : kinds).set(
          taskId as string,
          value as string,
        );
        return reply(input);
      }
      throw new HttpError(404);
    };
  const kaneoApi: ApiClient = {
    get: kaneoCall("GET"),
    post: kaneoCall("POST"),
    put: kaneoCall("PUT"),
    patch: kaneoCall("PATCH"),
    delete: kaneoCall("DELETE"),
  };

  const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  const openTask = vi.fn();
  const updateTask = vi.fn(async (id: string, changes: TaskChanges) => {
    failed(`update:${id}`);
    setTasks(store.tasks.map((x) => (x.id === id ? { ...x, ...changes } : x)));
  });
  const projectView = { isLoading: false, error: null as Error | null };

  (globalThis as Record<string, unknown>).__KANEO_PLUGIN_HOST__ = {
    usePlugin: () => ({ id: "sprint-gantt", settings: {} }),
    usePluginApi: () => pluginApi,
    useKaneoApi: () => kaneoApi,
    useProjectView: () => {
      const now = useSyncExternalStore(subscribe, () => store);
      // Kaneo lists archived tasks apart from the board, out of plugin views.
      // Its filters only narrow `tasks`, like the real host.
      const view = useMemo(() => {
        const board = now.tasks.filter((t) => t.status !== "archived");
        return {
          tasks: board.filter((t) => !now.hidden.has(t.id)),
          allTasks: board,
        };
      }, [now]);
      return { ...view, ...projectView };
    },
    useProject: () => ({
      data: options.projectLoading
        ? undefined
        : {
            id: PROJECT,
            workspaceId: WORKSPACE,
            name: "Plan",
            slug: "PLAN",
            columns: options.columns ?? COLUMNS,
          },
      isLoading: options.projectLoading ?? false,
      error: null,
    }),
    useUpdateTask: () => updateTask,
    useToast: () => toast,
    usePreferences: () => ({ weekStartsOn: 1 }),
    useCurrentUser: () =>
      options.signedOut
        ? null
        : { id: `user-${role}`, name: role, email: "", image: null },
    useT: () => translate,
    useNavigate: () => vi.fn(),
    useOpenTask: () => openTask,
  };

  return {
    server,
    toast,
    openTask,
    updateTask,
    relations,
    kinds,
    works,
    projectView,
    tasks: () => store.tasks,
    hide: (ids: string[]) => setStore({ hidden: new Set(ids) }),
    fail: (key: string) => void failing.add(key),
    heal: (key: string) => void failing.delete(key),
  };
}

type Wrapper = (props: { children: ReactNode }) => ReactNode;

// A fresh query cache for one test, without retries.
export function queryWrapper(): { client: QueryClient; wrapper: Wrapper } {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper: Wrapper = ({ children }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

export function renderWithQuery(ui: ReactNode): {
  client: QueryClient;
  unmount: () => void;
} {
  const { client, wrapper } = queryWrapper();
  const { unmount } = render(ui, { wrapper });
  return { client, unmount };
}
