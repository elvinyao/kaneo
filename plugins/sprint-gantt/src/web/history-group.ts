import type { ChangeEntry } from "../shared/history.js";

// Edits one person makes within a minute of each other read as one change.
export const SAME_EDIT_MS = 60 * 1000;

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// Keeps, per task, where the first entry found it and where the last left it,
// dropping tasks that ended where they started.
function span<T extends { id: string; from: unknown; to: unknown }>(
  lists: (T[] | undefined)[],
  moved: (change: T) => boolean,
): T[] {
  const byId = new Map<string, T>();
  for (const change of lists.flatMap((list) => list ?? [])) {
    const first = byId.get(change.id);
    byId.set(change.id, first ? { ...change, from: first.from } : change);
  }
  return [...byId.values()].filter(moved);
}

function merge(list: ChangeEntry[]): ChangeEntry {
  const first = list[0] as ChangeEntry;
  const last = list.at(-1) as ChangeEntry;
  if (list.length === 1) return first;
  const plans = list.flatMap((e) => (e.plan ? [e.plan] : []));
  const parents = span(
    list.map((e) => e.parents),
    (c) => c.from?.id !== c.to?.id,
  );
  const moved = span(
    list.map((e) => e.moved),
    (c) => !same(c.from, c.to),
  );
  const firstPlan = plans[0];
  const lastPlan = plans.at(-1);
  return {
    ...first,
    at: last.at,
    tasks: span(
      list.map((e) => e.tasks),
      (c) => !same(c.from, c.to),
    ),
    ...(parents.length ? { parents } : { parents: undefined }),
    ...(moved.length ? { moved } : { moved: undefined }),
    plan:
      firstPlan && lastPlan
        ? { before: firstPlan.before, after: lastPlan.after }
        : undefined,
  };
}

// Restoring dates and archiving stay entries of their own: a restore right
// after a drag must show, not cancel the drag out, and an archive entry's
// button puts that task back.
const alone = (entry: ChangeEntry) =>
  entry.reason === "restore" ||
  entry.reason === "archive" ||
  entry.reason === "unarchive";

// Entries in time order, merged where one person kept editing: each run of
// that person's entries, each within a minute of the one before, becomes one.
export function groupEntries(
  entries: readonly ChangeEntry[],
  within = SAME_EDIT_MS,
): ChangeEntry[] {
  const runs: ChangeEntry[][] = [];
  for (const entry of [...entries].sort((a, b) => a.at.localeCompare(b.at))) {
    const run = runs.at(-1);
    const previous = run?.at(-1);
    if (
      run &&
      previous &&
      !alone(entry) &&
      !alone(previous) &&
      previous.userId === entry.userId &&
      Date.parse(entry.at) - Date.parse(previous.at) <= within
    )
      run.push(entry);
    else runs.push([entry]);
  }
  // A run that ended where it began (moved and moved back) shows nothing.
  return runs
    .map(merge)
    .filter(
      (e) =>
        e.tasks.length ||
        e.parents?.length ||
        e.moved?.length ||
        e.archived?.length ||
        (e.plan && !same(e.plan.before, e.plan.after)),
    );
}
