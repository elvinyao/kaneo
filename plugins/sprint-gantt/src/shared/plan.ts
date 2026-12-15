import { z } from "zod";

// Plugin-owned dates are calendar days in Asia/Tokyo, written as YYYY-MM-DD.
export const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// Every plan change names the revision it was made against, so a stale
// screen gets a 409 instead of silently overwriting someone else's change.
const rev = z.number().int().nonnegative();

export const STATUS_GROUPS = ["todo", "doing", "done", "canceled"] as const;
export type StatusGroup = (typeof STATUS_GROUPS)[number];

const sprintFields = z.object({
  name: z.string().trim().min(1).max(100),
  start: isoDay,
  end: isoDay,
});

export const sprintInput = sprintFields
  .extend({ rev })
  .refine((s) => s.start <= s.end, { message: "start must not be after end" });

export const membershipInput = z.object({
  rev,
  sprintId: z.string().min(1).nullable(),
  // Optional new row order, so moving a row into a Sprint is one change.
  order: z.array(z.string().min(1)).max(5000).optional(),
});

export const orderInput = z.object({
  rev,
  order: z.array(z.string().min(1)).max(5000),
});

export const statusGroupsInput = z.object({
  rev,
  groups: z.record(z.string().min(1).max(200), z.enum(STATUS_GROUPS)),
});

export const restoreInput = z.object({ rev, versionId: z.string().min(1) });

export type Sprint = z.infer<typeof sprintFields> & { id: string };

export type Plan = {
  rev: number;
  sprints: Sprint[];
  // top-level task id -> sprint id
  membership: Record<string, string>;
  // top-level task ids in display order
  order: string[];
  // Kaneo column slug -> status group; unmapped columns are guessed
  statusGroups: Record<string, StatusGroup>;
};

export const emptyPlan = (): Plan => ({
  rev: 0,
  sprints: [],
  membership: {},
  order: [],
  statusGroups: {},
});

// Plans saved by the first prototype have no rev or status groups.
export const normalizePlan = (stored: Partial<Plan> | undefined): Plan => ({
  ...emptyPlan(),
  ...stored,
});

// Whether two plans hold the same content, whatever their rev or key order.
export function samePlan(a: Plan, b: Plan): boolean {
  const canonical = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .filter(([key]) => key !== "rev")
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([key, v]) => [key, canonical(v)]),
          )
        : value;
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

const holiday = z.object({ date: isoDay, name: z.string().trim().max(100) });

export const holidaysInput = z.object({
  holidays: z.array(holiday).max(2000),
});

// Replaces the public holidays with those of a calendar on the web.
export const holidayImportInput = z.object({ source: z.literal("google") });

export type Holiday = z.infer<typeof holiday>;

export const HOLIDAY_SETS = ["statutory", "company"] as const;
export type HolidaySet = (typeof HOLIDAY_SETS)[number];
export type Holidays = Record<HolidaySet, Holiday[]>;
