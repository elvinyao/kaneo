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

export const CHANGE_REASONS = [
  "drag",
  "pullBack",
  "create",
  "restore",
  "dueDate",
  "plan",
] as const;
export type ChangeReason = (typeof CHANGE_REASONS)[number];

export const changeInput = z.object({
  reason: z.enum(CHANGE_REASONS),
  tasks: z.array(taskChange).min(1).max(5000),
});

// Dated tasks as they were at one moment, for snapshots and versions.
const taskState = z.object({ title: z.string().max(500), ...span.shape });
export type TaskState = z.infer<typeof taskState>;
const taskStates = z.record(z.string().min(1), taskState);

export const snapshotInput = z.object({ tasks: taskStates });
export const namedVersionInput = z.object({
  name: z.string().trim().min(1).max(100),
  tasks: taskStates,
});

export type ChangeEntry = {
  id: string;
  at: string;
  userId: string | null;
  reason: ChangeReason;
  tasks: TaskChange[];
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
  plan: Plan;
};
