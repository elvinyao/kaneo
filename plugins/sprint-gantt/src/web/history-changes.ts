import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { dayFromYmd, isoFromDay, ymdFromDay } from "../shared/day.js";
import type {
  ChangeSpan,
  ParentChange,
  TaskState,
  Version,
} from "../shared/history.js";
import {
  allBars as bars,
  type Bar,
  type Model,
  parentsOf,
  type Relation,
} from "./model.js";

const span = (b: Bar) => ({
  start: ymdFromDay(b.start),
  end: ymdFromDay(b.end),
});

// Dates to put a task back to, from a version or a logged change.
export type RestoreTarget = {
  id: string;
  title: string;
  to: { start: string; end: string };
};

// A change the gantt writes: it always ends on two known dates.
export type DatedChange = {
  id: string;
  title: string;
  from: ChangeSpan | null;
  to: { start: string; end: string };
};

// History entries for every task whose dates differ between two models.
export function describeChanges(before: Model, after: Model): DatedChange[] {
  const old = new Map(bars(before).map((b) => [b.id, b]));
  return bars(after).flatMap((b) => {
    const was = old.get(b.id);
    if (was && was.start === b.start && was.end === b.end) return [];
    return [
      { id: b.id, title: b.title, from: was ? span(was) : null, to: span(b) },
    ];
  });
}

// Every task whose parent differs between two models.
export function describeParents(before: Model, after: Model): ParentChange[] {
  const was = parentsOf(before);
  const now = parentsOf(after);
  const titles = new Map(
    [...bars(before), ...bars(after)].map((b) => [b.id, b.title]),
  );
  const ref = (id: string | undefined) =>
    id ? { id, title: titles.get(id) as string } : null;
  return [...new Set([...was.keys(), ...now.keys()])]
    .filter((id) => was.get(id) !== now.get(id))
    .map((id) => ({
      id,
      title: titles.get(id) as string,
      from: ref(was.get(id)),
      to: ref(now.get(id)),
    }));
}

// The dated tasks of a model, as a snapshot stores them.
export function snapshotOf(model: Model): Record<string, TaskState> {
  return Object.fromEntries(
    bars(model).map((b) => [b.id, { title: b.title, ...span(b) }]),
  );
}

// Sub-task links for drawing a past version; older versions without saved
// parents fall back to today's links.
export function versionRelations(
  version: Version,
  live: readonly Relation[],
): Relation[] {
  if (!version.parents) return [...live];
  return Object.entries(version.parents).map(
    ([targetTaskId, sourceTaskId]) => ({
      id: `${sourceTaskId}:${targetTaskId}`,
      sourceTaskId,
      targetTaskId,
      relationType: "subtask",
    }),
  );
}

// Parent moves needed to put existing tasks back under the parents a version
// recorded. Targets deleted since the version are skipped.
export function versionParentChanges(
  version: Version,
  live: Model,
): ParentChange[] {
  if (!version.parents) return [];
  const titles = new Map(bars(live).map((b) => [b.id, b.title]));
  const now = parentsOf(live);
  const saved = version.parents;
  const ref = (id: string | undefined) =>
    id ? { id, title: titles.get(id) as string } : null;
  return Object.keys(version.tasks)
    .filter((id) => titles.has(id))
    .flatMap((id) => {
      const from = now.get(id);
      const raw = saved[id];
      const to = raw && titles.has(raw) ? raw : undefined;
      if (from === to) return [];
      return [
        {
          id,
          title: titles.get(id) as string,
          from: ref(from),
          to: ref(to),
        },
      ];
    });
}

// Tasks as they were in a version, for drawing it. Tasks deleted since then
// keep their saved title; status and assignee are today's.
export function versionTasks(
  version: Version,
  live: readonly PluginTask[],
  projectId: string,
): PluginTask[] {
  const byId = new Map(live.map((t) => [t.id, t]));
  return Object.entries(version.tasks).map(([id, saved]) => {
    const now = byId.get(id);
    return {
      id,
      projectId,
      number: now?.number ?? null,
      title: saved.title,
      description: null,
      status: now?.status ?? "",
      priority: now?.priority ?? null,
      assigneeId: now?.assigneeId ?? null,
      assigneeName: now?.assigneeName ?? null,
      startDate: isoFromDay(dayFromYmd(saved.start)),
      dueDate: isoFromDay(dayFromYmd(saved.end)),
    };
  });
}
