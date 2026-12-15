import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { dayFromIso, dayFromYmd } from "../shared/day.js";
import type { Plan, StatusGroup } from "../shared/plan.js";
import { arrange, rowCount } from "./arrange.js";

export type Bar = {
  id: string;
  title: string;
  start: number;
  end: number;
  status: StatusGroup;
  assigneeId: string | null;
  assigneeName: string | null;
  // The 作業 value, which colours the bar.
  work: string | null;
};

// A sub-task, in a row (lane) of its parent's box.
export type Kid = Bar & { lane: number };

// A テーマ or 一時タスク, in a row of its Sprint (or below every Sprint).
export type Item = Bar & { row: number; kids: Kid[]; lanes: number };

export type Frame = {
  id: string;
  name: string;
  start: number;
  end: number;
  items: Item[];
  rows: number;
};

export type Model = {
  frames: Frame[];
  loose: Item[];
  looseRows: number;
  undated: number;
};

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
  workOf: (taskId: string) => string | null;
};

function toBar(task: PluginTask, input: Input): Bar | null {
  const start = dayFromIso(task.startDate) ?? dayFromIso(task.dueDate);
  const end = dayFromIso(task.dueDate) ?? start;
  if (start === null || end === null) return null;
  return {
    id: task.id,
    title: task.title,
    start: Math.min(start, end),
    end: Math.max(start, end),
    status: input.statusOf(task.status),
    assigneeId: task.assigneeId,
    assigneeName: task.assigneeName,
    work: input.workOf(task.id),
  };
}

const byRow = <T extends { start: number }>(
  list: T[],
  rowOf: (x: T) => number,
) => list.sort((a, b) => rowOf(a) - rowOf(b) || a.start - b.start);

// Places items in rows and their sub-tasks in lanes, from the saved plan.
export function placeItems(
  items: Item[],
  rows: Plan["rows"],
  lanes: Plan["lanes"],
) {
  const at = arrange(items, rows);
  for (const item of items) {
    item.row = at.get(item.id) as number;
    const kidAt = arrange(item.kids, lanes);
    for (const kid of item.kids) kid.lane = kidAt.get(kid.id) as number;
    byRow(item.kids, (k) => k.lane);
    item.lanes = Math.max(1, rowCount(kidAt.values()));
  }
  byRow(items, (i) => i.row);
  return rowCount(at.values());
}

export function buildModel(input: Input): Model {
  const { tasks, relations, plan } = input;
  const bars = new Map<string, Bar>();
  let undated = 0;
  for (const task of tasks) {
    const bar = toBar(task, input);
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
  const asItem = (bar: Bar): Item => ({ ...bar, row: 0, kids: [], lanes: 1 });
  for (const bar of bars.values()) {
    if (!parentOf.has(bar.id)) items.set(bar.id, asItem(bar));
  }
  for (const bar of bars.values()) {
    const parentId = parentOf.get(bar.id);
    if (parentId === undefined) continue;
    const parent = items.get(parentId);
    // Only two task levels: a grandchild is shown as its own top-level row.
    if (parent) parent.kids.push({ ...bar, lane: 0 });
    else items.set(bar.id, asItem(bar));
  }

  const frames: Frame[] = [...plan.sprints]
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((s) => ({
      id: s.id,
      name: s.name,
      start: dayFromYmd(s.start),
      end: dayFromYmd(s.end),
      items: [],
      rows: 0,
    }));
  const frameById = new Map(frames.map((f) => [f.id, f]));
  const loose: Item[] = [];
  for (const item of items.values()) {
    const frame = frameById.get(plan.membership[item.id] ?? "");
    if (frame) frame.items.push(item);
    else loose.push(item);
  }
  for (const frame of frames) {
    frame.rows = placeItems(frame.items, plan.rows, plan.lanes);
  }
  const looseRows = placeItems(loose, plan.rows, plan.lanes);
  return { frames, loose, looseRows, undated };
}

export type Arrangement = Pick<Plan, "membership" | "rows" | "lanes">;

// Where every task sits in a model, to save as the plan's arrangement.
export function arrangementOf(model: Model): Arrangement {
  const membership: Record<string, string> = {};
  const rows: Record<string, number> = {};
  const lanes: Record<string, number> = {};
  const add = (items: Item[], frame: Frame | null) => {
    for (const item of items) {
      if (frame) membership[item.id] = frame.id;
      rows[item.id] = item.row;
      for (const kid of item.kids) lanes[kid.id] = kid.lane;
    }
  };
  for (const frame of model.frames) add(frame.items, frame);
  add(model.loose, null);
  return { membership, rows, lanes };
}

// Every top-level item and every bar, for lookups.
export const allItems = (model: Model) => [
  ...model.frames.flatMap((f) => f.items),
  ...model.loose,
];
export const allBars = (model: Model): Bar[] =>
  allItems(model).flatMap((item) => [item, ...item.kids]);
