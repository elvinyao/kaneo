import type { Plan, Sprint, StatusGroup } from "./plan.js";

// One key's value before and after; null where the key did not exist.
export type Change<T> = { from: T | null; to: T | null };
type Changes<T> = Record<string, Change<T>>;

// What a plan change did: only the keys that changed, only the parts that
// have any. Sprints are keyed by id.
export type PlanDiff = {
  sprints?: Changes<Sprint>;
  membership?: Changes<string>;
  rows?: Changes<number>;
  lanes?: Changes<number>;
  statusGroups?: Changes<StatusGroup>;
  workColors?: Changes<string>;
};
type Part = keyof PlanDiff;
const PARTS: Part[] = [
  "sprints",
  "membership",
  "rows",
  "lanes",
  "statusGroups",
  "workColors",
];

// Same content, whatever the key order.
const canonical = (value: unknown): unknown =>
  value && typeof value === "object"
    ? Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, v]) => [key, canonical(v)])
    : value;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const valueOf = <T>(record: Record<string, T>, key: string) =>
  Object.hasOwn(record, key) ? (record[key] as T) : null;

// Every key either side has, `after`'s first; `compact` drops the unchanged.
function changesOf<T>(
  before: Record<string, T>,
  after: Record<string, T>,
): Changes<T> {
  const keys = new Set([...Object.keys(after), ...Object.keys(before)]);
  return Object.fromEntries(
    [...keys].map((key) => [
      key,
      { from: valueOf(before, key), to: valueOf(after, key) },
    ]),
  );
}

// Drops unchanged keys and parts left empty. Built with fromEntries, so a key
// such as "__proto__" stays an ordinary key.
const compact = (parts: [Part, Changes<unknown>][]): PlanDiff =>
  Object.fromEntries(
    parts
      .map(
        ([part, changes]) =>
          [
            part,
            Object.fromEntries(
              Object.entries(changes).filter(([, c]) => !same(c.from, c.to)),
            ),
          ] as const,
      )
      .filter(([, changes]) => Object.keys(changes).length > 0),
  );

const byId = (sprints: Sprint[]) =>
  Object.fromEntries(sprints.map((s) => [s.id, s]));

// Ignores rev.
export function diffPlans(before: Plan, after: Plan): PlanDiff {
  return compact(
    PARTS.map((part) => [
      part,
      part === "sprints"
        ? changesOf(byId(before.sprints), byId(after.sprints))
        : changesOf<unknown>(before[part], after[part]),
    ]),
  );
}

// Diffs of consecutive changes as one: where each key started in the first
// diff that has it, and where the last one left it.
export function mergePlanDiffs(diffs: readonly PlanDiff[]): PlanDiff {
  const parts = new Map<Part, Map<string, Change<unknown>>>();
  for (const diff of diffs) {
    for (const part of PARTS) {
      const into = parts.get(part) ?? new Map<string, Change<unknown>>();
      for (const [key, change] of Object.entries(diff[part] ?? {})) {
        const first = into.get(key);
        into.set(key, {
          from: first ? first.from : change.from,
          to: change.to,
        });
      }
      parts.set(part, into);
    }
  }
  return compact(
    [...parts].map(([part, changes]) => [part, Object.fromEntries(changes)]),
  );
}

export const isEmptyPlanDiff = (diff: PlanDiff) =>
  PARTS.every((part) => Object.keys(diff[part] ?? {}).length === 0);
