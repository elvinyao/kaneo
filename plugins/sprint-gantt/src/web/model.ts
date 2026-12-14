import type { PluginTask } from "@kaneo/plugin-sdk/web";
import type { Plan } from "../shared/plan.js";
import { dayFromIso, dayFromYmd } from "./day.js";

export type StatusGroup = "todo" | "doing" | "done";

export type Bar = {
  id: string;
  title: string;
  start: number;
  end: number;
  status: StatusGroup;
  assigneeName: string | null;
};

export type Item = Bar & { kids: Bar[] };

export type Frame = {
  id: string;
  name: string;
  start: number;
  end: number;
  items: Item[];
};

export type Model = { frames: Frame[]; loose: Item[]; undated: number };

export type Relation = {
  sourceTaskId: string;
  targetTaskId: string;
  relationType: string;
};

type Input = {
  tasks: readonly PluginTask[];
  relations: readonly Relation[];
  plan: Plan;
  statusOf: (status: string) => StatusGroup;
};

function toBar(task: PluginTask, statusOf: Input["statusOf"]): Bar | null {
  const start = dayFromIso(task.startDate) ?? dayFromIso(task.dueDate);
  const end = dayFromIso(task.dueDate) ?? start;
  if (start === null || end === null) return null;
  return {
    id: task.id,
    title: task.title,
    start: Math.min(start, end),
    end: Math.max(start, end),
    status: statusOf(task.status),
    assigneeName: task.assigneeName,
  };
}

export function buildModel({ tasks, relations, plan, statusOf }: Input): Model {
  const bars = new Map<string, Bar>();
  let undated = 0;
  for (const task of tasks) {
    const bar = toBar(task, statusOf);
    if (bar) bars.set(task.id, bar);
    else undated += 1;
  }

  const parentOf = new Map<string, string>();
  for (const r of relations) {
    if (r.relationType !== "subtask") continue;
    if (bars.has(r.sourceTaskId) && bars.has(r.targetTaskId)) {
      parentOf.set(r.targetTaskId, r.sourceTaskId);
    }
  }

  const items = new Map<string, Item>();
  for (const bar of bars.values()) {
    if (!parentOf.has(bar.id)) items.set(bar.id, { ...bar, kids: [] });
  }
  for (const [kidId, parentId] of parentOf) {
    const parent = items.get(parentId);
    const kid = bars.get(kidId);
    // Only two task levels: a grandchild is shown as its own top-level row.
    if (parent && kid) parent.kids.push(kid);
    else if (kid && !items.has(kidId)) items.set(kidId, { ...kid, kids: [] });
  }
  for (const item of items.values())
    item.kids.sort((a, b) => a.start - b.start);

  const rank = new Map(plan.order.map((id, i) => [id, i]));
  const ordered = [...items.values()].sort(
    (a, b) =>
      (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER) || a.start - b.start,
  );

  const frames: Frame[] = [...plan.sprints]
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((s) => ({
      id: s.id,
      name: s.name,
      start: dayFromYmd(s.start),
      end: dayFromYmd(s.end),
      items: [],
    }));
  const frameById = new Map(frames.map((f) => [f.id, f]));
  const loose: Item[] = [];
  for (const item of ordered) {
    const frame = frameById.get(plan.membership[item.id] ?? "");
    if (frame) frame.items.push(item);
    else loose.push(item);
  }
  return { frames, loose, undated };
}
