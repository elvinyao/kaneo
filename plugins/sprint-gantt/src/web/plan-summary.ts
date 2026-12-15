import { dayFromYmd, shortLabel } from "../shared/day.js";
import type { Plan, Sprint } from "../shared/plan.js";

export type PlanLine =
  | { key: "sprintAdded" | "sprintRemoved"; name: string }
  | { key: "sprintChanged"; name: string; from: string; to: string }
  | { key: "moved"; count: number }
  | { key: "rows" | "statusGroups" | "workColors" };

const range = (s: Sprint) =>
  `${shortLabel(dayFromYmd(s.start))}–${shortLabel(dayFromYmd(s.end))}`;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// What a plan change did, one line per kind of change.
export function planSummary(before: Plan, after: Plan): PlanLine[] {
  const lines: PlanLine[] = [];
  const old = new Map(before.sprints.map((s) => [s.id, s]));
  const now = new Map(after.sprints.map((s) => [s.id, s]));
  for (const s of after.sprints) {
    const was = old.get(s.id);
    if (!was) lines.push({ key: "sprintAdded", name: s.name });
    else if (!same(was, s)) {
      lines.push({
        key: "sprintChanged",
        name: s.name,
        from: `${was.name} ${range(was)}`,
        to: `${s.name} ${range(s)}`,
      });
    }
  }
  for (const s of before.sprints) {
    if (!now.has(s.id)) lines.push({ key: "sprintRemoved", name: s.name });
  }
  const ids = new Set([
    ...Object.keys(before.membership),
    ...Object.keys(after.membership),
  ]);
  const moved = [...ids].filter(
    (id) => before.membership[id] !== after.membership[id],
  ).length;
  // Removing a Sprint also clears its memberships; that is one change, not two.
  if (moved > 0 && !lines.some((l) => l.key === "sprintRemoved")) {
    lines.push({ key: "moved", count: moved });
  } else if (
    moved === 0 &&
    !(same(before.rows, after.rows) && same(before.lanes, after.lanes))
  ) {
    lines.push({ key: "rows" });
  }
  if (!same(before.statusGroups, after.statusGroups))
    lines.push({ key: "statusGroups" });
  if (!same(before.workColors, after.workColors))
    lines.push({ key: "workColors" });
  return lines;
}
