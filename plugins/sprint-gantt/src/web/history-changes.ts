import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { dayFromYmd, isoFromDay, ymdFromDay } from "../shared/day.js";
import type { ChangeSpan, TaskState, Version } from "../shared/history.js";
import type { Bar, Model } from "./model.js";

const bars = (m: Model): Bar[] =>
  [...m.frames.flatMap((f) => f.items), ...m.loose].flatMap((item) => [
    item,
    ...item.kids,
  ]);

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

// The dated tasks of a model, as a snapshot stores them.
export function snapshotOf(model: Model): Record<string, TaskState> {
  return Object.fromEntries(
    bars(model).map((b) => [b.id, { title: b.title, ...span(b) }]),
  );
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
