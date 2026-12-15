import { today, ymdFromDay } from "../shared/day.js";
import type {
  ChangeEntry,
  TaskState,
  Version,
  VersionMeta,
} from "../shared/history.js";
import { normalizePlan, type Plan } from "../shared/plan.js";
import type { Kaneo } from "./context.js";
import { withLock } from "./lock.js";

// Storage lists at most 1000 keys, sorted, with no cursor. Change entries are
// therefore keyed by Tokyo day, with a small index of the days that have any.
const logPrefix = (projectId: string, day: string) =>
  `log:${projectId}:${day}:`;
const daysKey = (projectId: string) => `logdays:${projectId}`;
const versionsKey = (projectId: string) => `versions:${projectId}`;
const versionKey = (projectId: string, id: string) =>
  `version:${projectId}:${id}`;

// A gantt drag also makes Kaneo send a due-date event; within this window the
// two describe the same change and only the gantt's entry is kept.
const SAME_CHANGE_MS = 2 * 60 * 1000;

type NewEntry = Pick<
  ChangeEntry,
  "reason" | "tasks" | "parents" | "archived" | "moved" | "plan"
>;

export const tokyoDay = (now = Date.now()) => ymdFromDay(today(now));

const sameDueChange = (a: ChangeEntry, b: NewEntry, now: number) =>
  now - Date.parse(a.at) < SAME_CHANGE_MS &&
  b.tasks.some((t) =>
    a.tasks.some((u) => u.id === t.id && u.to?.end === t.to?.end),
  );

export function historyStore(
  kaneo: Kaneo,
  workspaceId: string,
  userId: string | null,
) {
  const storage = kaneo.storage(workspaceId);
  const lock = (key: string, run: () => Promise<void>) =>
    withLock(`${workspaceId}:${key}`, run);

  const entries = async (projectId: string, day: string) =>
    (
      await storage.list<ChangeEntry>({
        prefix: logPrefix(projectId, day),
        limit: 1000,
      })
    ).map(({ value }) =>
      // Entries saved before rows existed carry a row order instead.
      value.plan
        ? {
            ...value,
            plan: {
              before: normalizePlan(value.plan.before),
              after: normalizePlan(value.plan.after),
            },
          }
        : value,
    );

  return {
    entries,

    async days(projectId: string): Promise<string[]> {
      return (await storage.get<string[]>(daysKey(projectId))) ?? [];
    },

    async log(projectId: string, entry: NewEntry): Promise<ChangeEntry | null> {
      const now = Date.now();
      const day = tokyoDay(now);
      const recent = await entries(projectId, day);
      if (entry.reason === "dueDate") {
        const covered = recent.some(
          (e) => e.reason !== "dueDate" && sameDueChange(e, entry, now),
        );
        if (covered) return null;
      } else {
        for (const e of recent) {
          if (e.reason === "dueDate" && sameDueChange(e, entry, now)) {
            await storage.delete(`${logPrefix(projectId, day)}${e.id}`);
          }
        }
      }
      const at = new Date(now).toISOString();
      const saved: ChangeEntry = {
        id: `${at}-${crypto.randomUUID().slice(0, 8)}`,
        at,
        userId,
        ...entry,
      };
      await storage.set(`${logPrefix(projectId, day)}${saved.id}`, saved);
      await lock(daysKey(projectId), async () => {
        const days = (await storage.get<string[]>(daysKey(projectId))) ?? [];
        if (!days.includes(day)) {
          await storage.set(daysKey(projectId), [...days, day].sort());
        }
      });
      return saved;
    },

    async versions(projectId: string): Promise<VersionMeta[]> {
      return (await storage.get<VersionMeta[]>(versionsKey(projectId))) ?? [];
    },

    async version(projectId: string, id: string): Promise<Version | undefined> {
      const version = await storage.get<Version>(versionKey(projectId, id));
      return version && { ...version, plan: normalizePlan(version.plan) };
    },

    // Saves a version; a daily snapshot is written once per Tokyo day.
    async saveVersion(
      projectId: string,
      input: {
        name: string | null;
        tasks: Record<string, TaskState>;
        parents?: Record<string, string>;
        plan: Plan;
      },
    ): Promise<VersionMeta | null> {
      const now = Date.now();
      const at = new Date(now).toISOString();
      const daily = input.name === null;
      const id = daily
        ? `daily-${tokyoDay(now)}`
        : `named-${at}-${crypto.randomUUID().slice(0, 8)}`;
      let meta: VersionMeta | null = null;
      await lock(versionsKey(projectId), async () => {
        const list =
          (await storage.get<VersionMeta[]>(versionsKey(projectId))) ?? [];
        if (list.some((v) => v.id === id)) return;
        meta = {
          id,
          kind: daily ? "daily" : "named",
          name: input.name,
          at,
          userId,
        };
        const version: Version = {
          ...meta,
          tasks: input.tasks,
          ...(input.parents ? { parents: input.parents } : {}),
          plan: input.plan,
        };
        await storage.set(versionKey(projectId, id), version);
        await storage.set(versionsKey(projectId), [...list, meta]);
      });
      return meta;
    },
  };
}
