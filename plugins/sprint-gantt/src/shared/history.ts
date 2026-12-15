import { z } from "zod";
import { isoDay, type Plan } from "./plan.js";

const span = z.object({ start: isoDay, end: isoDay });

// A due-date event from Kaneo knows only one end of the span.
const changeSpan = z.object({
  start: isoDay.nullable(),
  end: isoDay.nullable(),
});
export type ChangeSpan = z.infer<typeof changeSpan>;

const taskChange = z.object({
  id: z.string().min(1),
  title: z.string().max(500),
  from: changeSpan.nullable(),
  to: changeSpan.nullable(),
});
export type TaskChange = z.infer<typeof taskChange>;

// A task's parent before and after a move; null: a top-level task.
const parentRef = z
  .object({ id: z.string().min(1), title: z.string().max(500) })
  .nullable();
const parentChange = z.object({
  id: z.string().min(1),
  title: z.string().max(500),
  from: parentRef,
  to: parentRef,
});
export type ParentChange = z.infer<typeof parentChange>;

export const CHANGE_REASONS = [
  "drag",
  "parent",
  "pullBack",
  "create",
  "restore",
  "dueDate",
  "plan",
] as const;
export type ChangeReason = (typeof CHANGE_REASONS)[number];

export const changeInput = z
  .object({
    reason: z.enum(CHANGE_REASONS),
    tasks: z.array(taskChange).max(5000),
    parents: z.array(parentChange).max(5000).optional(),
  })
  .refine((c) => c.tasks.length + (c.parents?.length ?? 0) > 0, {
    message: "nothing changed",
  });

// Dated tasks as they were at one moment, for snapshots and versions.
const taskState = z.object({ title: z.string().max(500), ...span.shape });
export type TaskState = z.infer<typeof taskState>;
const taskStates = z.record(z.string().min(1), taskState);
// Sub-task id -> parent task id, saved with a version so parent moves restore too.
const parentMap = z.record(z.string().min(1), z.string().min(1));

export const snapshotInput = z.object({
  tasks: taskStates,
  parents: parentMap.optional(),
});
export const namedVersionInput = z.object({
  name: z.string().trim().min(1).max(100),
  tasks: taskStates,
  parents: parentMap.optional(),
});

export type ChangeEntry = {
  id: string;
  at: string;
  userId: string | null;
  reason: ChangeReason;
  tasks: TaskChange[];
  parents?: ParentChange[];
  plan?: { before: Plan; after: Plan };
};

export type VersionMeta = {
  id: string;
  kind: "daily" | "named";
  name: string | null;
  at: string;
  userId: string | null;
};

export type Version = VersionMeta & {
  tasks: Record<string, TaskState>;
  // Missing on versions saved before parent moves existed.
  parents?: Record<string, string>;
  plan: Plan;
};
