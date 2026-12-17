import { randomBytes } from "node:crypto";
import { type APIRequestContext, request } from "@playwright/test";
import { API, authFile, type Role, WEB } from "./env.js";

export type Project = { id: string; columns: string[] };
export type Dates = { start: string; end: string };
type TaskInput = {
  title: string;
  start: string;
  end: string;
  status?: string;
  parent?: string;
};

// The Tokyo calendar day of an ISO time, as the plugin reads it.
const ymd = (iso: string): string =>
  new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

// Sets up and reads back data through Kaneo's API, as one signed-in user.
export class Kaneo {
  private constructor(
    private readonly api: APIRequestContext,
    readonly workspaceId: string,
  ) {}

  static async as(role: Role): Promise<Kaneo> {
    const api = await request.newContext({
      baseURL: API,
      storageState: authFile(role),
      extraHTTPHeaders: { Origin: WEB },
    });
    const list = await send(api, "GET", "workspace");
    const workspaces = Array.isArray(list) ? list : list.workspaces;
    return new Kaneo(api, workspaces[0].id);
  }

  // Kaneo's JSON, read loosely: each test checks the fields it uses.
  call(method: string, path: string, data?: unknown): Promise<any> {
    return send(this.api, method, path, data);
  }

  // A new project per test, so tests never share rows or plans.
  async project(): Promise<Project> {
    const slug = `E${randomBytes(3).toString("hex").toUpperCase()}`;
    const { id } = await this.call("POST", "project", {
      name: `Gantt ${slug}`,
      slug,
      icon: "Layers",
      workspaceId: this.workspaceId,
    });
    const cols = await this.call("GET", `column/${id}`);
    const list: { slug: string }[] = Array.isArray(cols) ? cols : cols.columns;
    return { id, columns: list.map((c) => c.slug) };
  }

  async task(project: Project, t: TaskInput): Promise<string> {
    const { id } = await this.call("POST", `task/${project.id}`, {
      title: t.title,
      description: t.title,
      startDate: `${t.start}T00:00:00.000Z`,
      dueDate: `${t.end}T00:00:00.000Z`,
      priority: "medium",
      status: t.status ?? project.columns[0],
    });
    if (t.parent) {
      await this.call("POST", "task-relation", {
        sourceTaskId: t.parent,
        targetTaskId: id,
        relationType: "subtask",
      });
    }
    return id;
  }

  async tasks(
    project: Project,
  ): Promise<{ id: string; title: string; status: string }[]> {
    const board = await this.call("GET", `task/tasks/${project.id}`);
    const columns: {
      tasks?: { id: string; title: string; status: string }[];
    }[] = board.data?.columns ?? board.columns ?? [];
    return columns.flatMap((c) => c.tasks ?? []);
  }

  async status(taskId: string): Promise<string> {
    const task = await this.call("GET", `task/${taskId}`);
    return task.status;
  }

  async dates(taskId: string): Promise<Dates> {
    const task = await this.call("GET", `task/${taskId}`);
    return { start: ymd(task.startDate), end: ymd(task.dueDate) };
  }

  async setDates(taskId: string, start: string, end: string): Promise<void> {
    await this.call("PATCH", `task/${taskId}`, {
      startDate: `${start}T00:00:00.000Z`,
      dueDate: `${end}T00:00:00.000Z`,
    });
  }

  plan(project: Project): Promise<{
    rev: number;
    sprints: { id: string; name: string; start: string; end: string }[];
    membership: Record<string, string>;
    rows: Record<string, number>;
    lanes: Record<string, number>;
    workColors: Record<string, string>;
  }> {
    return this.call("GET", `plugins/sprint-gantt/projects/${project.id}/plan`);
  }

  async sprint(
    project: Project,
    name: string,
    start: string,
    end: string,
    members: string[] = [],
  ): Promise<string> {
    const base = `plugins/sprint-gantt/projects/${project.id}`;
    const { rev } = await this.plan(project);
    const plan = await this.call("POST", `${base}/sprints`, {
      rev,
      name,
      start,
      end,
    });
    const id: string = plan.sprints.find(
      (s: { name: string }) => s.name === name,
    ).id;
    if (members.length > 0) {
      await this.call("PUT", `${base}/arrangement`, {
        rev: plan.rev,
        membership: {
          ...plan.membership,
          ...Object.fromEntries(members.map((taskId) => [taskId, id])),
        },
        rows: plan.rows,
        lanes: plan.lanes,
      });
    }
    return id;
  }

  // Saves these rows as the plan's, keeping each task's Sprint and lanes.
  async arrange(project: Project, rows: Record<string, number>): Promise<void> {
    const plan = await this.plan(project);
    await this.call(
      "PUT",
      `plugins/sprint-gantt/projects/${project.id}/arrangement`,
      { rev: plan.rev, membership: plan.membership, rows, lanes: plan.lanes },
    );
  }

  dispose(): Promise<void> {
    return this.api.dispose();
  }
}

async function send(
  api: APIRequestContext,
  method: string,
  path: string,
  data?: unknown,
  // Kaneo's JSON, read loosely: each test checks the fields it uses.
): Promise<any> {
  for (;;) {
    const response = await api.fetch(path, { method, data });
    if (response.status() === 429) {
      await new Promise((wait) => setTimeout(wait, 2000));
      continue;
    }
    const text = await response.text();
    if (!response.ok()) {
      throw new Error(
        `${method} ${path} -> ${response.status()} ${text.slice(0, 300)}`,
      );
    }
    return text ? JSON.parse(text) : null;
  }
}
