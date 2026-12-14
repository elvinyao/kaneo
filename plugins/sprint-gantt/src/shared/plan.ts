import { z } from "zod";

// Plugin-owned dates are calendar days in Asia/Tokyo, written as YYYY-MM-DD.
export const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const sprintInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    start: isoDay,
    end: isoDay,
  })
  .refine((s) => s.start <= s.end, { message: "start must not be after end" });

export const membershipInput = z.object({
  sprintId: z.string().min(1).nullable(),
});

export const orderInput = z.object({
  order: z.array(z.string().min(1)).max(5000),
});

export const holidaysInput = z.object({
  holidays: z
    .array(z.object({ date: isoDay, name: z.string().trim().max(100) }))
    .max(2000),
});

export type Sprint = z.infer<typeof sprintInput> & { id: string };

export type Plan = {
  sprints: Sprint[];
  // top-level task id -> sprint id
  membership: Record<string, string>;
  // top-level task ids in display order
  order: string[];
};

export type Holiday = z.infer<typeof holidaysInput>["holidays"][number];

export const emptyPlan = (): Plan => ({
  sprints: [],
  membership: {},
  order: [],
});
