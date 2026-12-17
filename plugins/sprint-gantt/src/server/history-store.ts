import type { StorageEntry } from "@kaneo/plugin-sdk/server";
import type {
  ChangeEntry,
  TaskState,
  Version,
  VersionMeta,
} from "../shared/history.js";
import { normalizePlan, type Plan } from "../shared/plan.js";
import type { Kaneo } from "./context.js";
import { withLock } from "./lock.js";
import {
  hourPrefixes,
  logPrefix,
  minutePrefixes,
  sixtyPrefixes,
  tokyoDay,
} from "./log-keys.js";
import { fromStored, type StoredEntry } from "./stored-entry.js";

// Storage lists at most 1000 keys, sorted, with no cursor. Change entries are
// therefore keyed by Tokyo day, with a small index of the days that have any.
const LIST_MAX = 1000;
const daysKey = (projectId: string) => `logdays:${projectId}`;
const versionsKey = (projectId: string) => `versions:${projectId}`;
const versionKey = (projectId: string, id: string) =>
  `version:${projectId}:${id}`;

// A gantt drag also makes Kaneo send a due-date event; within this window the
// two describe the same change and only the gantt's entry is kept.
const SAME_CHANGE_MS = 2 * 60 * 1000;

type NewEntry = Pick<
  ChangeEntry,
  "reason" | "tasks" | "parents" | "archived" | "moved" | "planDiff"
>;

// How a full listing is read again in finer prefixes, one level at a time.
type Split = (prefix: string) => string[];

// Code-unit order, the order the keys were written in; the database may
// collate them differently.
const byKey = (a: { key: string }, b: { key: string }) =>
  Number(a.key > b.key) - Number(a.key < b.key);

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

  // Lists everything under `prefix`. A listing that comes back full is read
  // again by the finer prefixes of the next split; a full one at the last
  // level is kept as it is.
  async function listAll(
    prefix: string,
    splits: Split[],
  ): Promise<StorageEntry<StoredEntry>[]> {
    const found = await storage.list<StoredEntry>({ prefix, limit: LIST_MAX });
    if (found.length < LIST_MAX) return found;
    const [split, ...finer] = splits;
    if (!split) {
      kaneo.log.warn(
        `sprint-gantt history: ${prefix} has at least ${LIST_MAX} entries; only the first ${LIST_MAX} are read, which may be all of them`,
      );
      return found;
    }
    const all: StorageEntry<StoredEntry>[] = [];
    for (const part of split(prefix)) all.push(...(await listAll(part, finer)));
    return all;
  }

  // A day splits into hours, minutes, then seconds.
  const entries = async (projectId: string, day: string) =>
    (
      await listAll(logPrefix(projectId, day), [
        (prefix) => hourPrefixes(prefix, day),
        sixtyPrefixes,
        sixtyPrefixes,
      ])
    )
      .sort(byKey)
      .map(({ value }) => fromStored(value));

  // Entries of the minutes the dedupe window touches, across Tokyo midnight.
  async function recent(projectId: string, now: number) {
    const found: StorageEntry<StoredEntry>[] = [];
    for (const prefix of minutePrefixes(projectId, now - SAME_CHANGE_MS, now)) {
      found.push(...(await listAll(prefix, [sixtyPrefixes])));
    }
    return found;
  }

  return {
    entries,

    async days(projectId: string): Promise<string[]> {
      return (await storage.get<string[]>(daysKey(projectId))) ?? [];
    },

    async log(projectId: string, entry: NewEntry): Promise<ChangeEntry | null> {
      const now = Date.now();
      const day = tokyoDay(now);
      // Only entries with task dates (not plan entries) can match a due date.
      const near = entry.tasks.length ? await recent(projectId, now) : [];
      if (entry.reason === "dueDate") {
        const covered = near.some(
          ({ value }) =>
            value.reason !== "dueDate" && sameDueChange(value, entry, now),
        );
        if (covered) return null;
      } else {
        for (const { key, value } of near) {
          if (value.reason === "dueDate" && sameDueChange(value, entry, now)) {
            await storage.delete(key);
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
