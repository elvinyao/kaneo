import { dayFromYmd, shortLabel } from "../shared/day.js";
import type { Sprint } from "../shared/plan.js";
import type { PlanDiff } from "../shared/plan-diff.js";

export type PlanLine =
  | { key: "sprintAdded" | "sprintRemoved"; name: string }
  | { key: "sprintChanged"; name: string; from: string; to: string }
  | { key: "moved"; count: number }
  | { key: "rows" | "statusGroups" | "workColors" };

const range = (s: Sprint) =>
  `${shortLabel(dayFromYmd(s.start))}–${shortLabel(dayFromYmd(s.end))}`;
const count = (changes: object | undefined) =>
  Object.keys(changes ?? {}).length;

// What a plan change did, one line per kind of change.
export function planSummary(diff: PlanDiff): PlanLine[] {
  const lines: PlanLine[] = [];
  // By date, as the gantt stacks them: stored diffs keep no key order.
  const sprints = Object.values(diff.sprints ?? {})
    .map((c) => ({ ...c, at: (c.to ?? c.from) as Sprint }))
    .sort((a, b) => a.at.start.localeCompare(b.at.start));
  for (const { from: was, to: s } of sprints) {
    if (!s) continue;
    if (!was) lines.push({ key: "sprintAdded", name: s.name });
    else {
      lines.push({
        key: "sprintChanged",
        name: s.name,
        from: `${was.name} ${range(was)}`,
        to: `${s.name} ${range(s)}`,
      });
    }
  }
  for (const { from: was, to: s } of sprints) {
    if (was && !s) lines.push({ key: "sprintRemoved", name: was.name });
  }
  const moved = count(diff.membership);
  // Removing a Sprint also clears its memberships; that is one change, not two.
  if (moved > 0 && !lines.some((l) => l.key === "sprintRemoved")) {
    lines.push({ key: "moved", count: moved });
  } else if (moved === 0 && count(diff.rows) + count(diff.lanes) > 0) {
    lines.push({ key: "rows" });
  }
  if (count(diff.statusGroups) > 0) lines.push({ key: "statusGroups" });
  if (count(diff.workColors) > 0) lines.push({ key: "workColors" });
  return lines;
}
