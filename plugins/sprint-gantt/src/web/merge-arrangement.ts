import type { Arrangement } from "./model.js";

// A Sprint's id, or null below every Sprint.
type Group = string | null;

const add = <K>(lists: Map<K, string[]>, key: K, id: string) =>
  lists.set(key, [...(lists.get(key) ?? []), id]);

// The group of every task with a row.
const groupsOf = (a: Arrangement) =>
  new Map(
    Object.keys(a.rows).map((id): [string, Group] => [
      id,
      a.membership[id] ?? null,
    ]),
  );

// Each group's tasks with a row, top to bottom. Old saves could put several
// on one row; those keep the order of their ids.
function byGroup(a: Arrangement, keep: (id: string) => boolean) {
  const groups = new Map<Group, string[]>();
  const ids = Object.entries(a.rows)
    .filter(([id]) => keep(id))
    .sort(([x, rx], [y, ry]) => rx - ry || x.localeCompare(y));
  for (const [id] of ids) add(groups, a.membership[id] ?? null, id);
  return groups;
}

// The drawn tasks in the order of `after`, and each hidden task under the
// drawn task it followed in the saved order (or at the top of its group),
// after any task just dropped in below that one; every group from row 0.
function mergeRows(
  saved: Arrangement,
  before: Arrangement,
  after: Arrangement,
  hidden: ReadonlySet<string>,
) {
  const was = groupsOf(before);
  const now = groupsOf(after);
  const under = new Map<string, string[]>();
  const top = new Map<Group, string[]>();
  const placed = byGroup(saved, (id) => hidden.has(id) || now.has(id));
  for (const [group, ids] of placed) {
    let anchor: string | null = null;
    for (const id of ids) {
      // A task that has gone to another group is no anchor here.
      if (!hidden.has(id)) anchor = now.get(id) === group ? id : anchor;
      else if (anchor) add(under, anchor, id);
      else add(top, group, id);
    }
  }

  const drawn = byGroup(after, () => true);
  const rows: Record<string, number> = {};
  for (const group of new Set([...drawn.keys(), ...top.keys()])) {
    const order: string[] = [];
    let waiting = top.get(group) ?? [];
    for (const id of drawn.get(group) ?? []) {
      if (was.get(id) === group) {
        order.push(...waiting);
        waiting = [];
      }
      order.push(id);
      waiting = [...waiting, ...(under.get(id) ?? [])];
    }
    [...order, ...waiting].forEach((id, row) => {
      rows[id] = row;
    });
  }
  return rows;
}

// The arrangement to save after an edit. `before` and `after` are what the
// gantt drew around the edit, `saved` is the plan it is saved over, and
// `known` every task Kaneo still has. The gantt leaves out tasks Kaneo's
// filters hide and tasks without dates: those keep their Sprint, row and
// lane. Tasks Kaneo no longer has are dropped.
export function mergeArrangement(
  saved: Arrangement,
  before: Arrangement,
  after: Arrangement,
  known: ReadonlySet<string>,
): Arrangement {
  const drawn = new Set(
    [before, after].flatMap((a) => [
      ...Object.keys(a.rows),
      ...Object.keys(a.lanes),
    ]),
  );
  const hidden = new Set(
    [saved.membership, saved.rows, saved.lanes]
      .flatMap((table) => Object.keys(table))
      .filter((id) => !drawn.has(id) && known.has(id)),
  );
  // A sub-task's lane is saved with its parent's row, which stays while
  // Kaneo has the parent. So with nothing hidden, no sub-task is drawn on
  // its own for want of its parent, and the gantt's arrangement is whole.
  if (!hidden.size) return after;

  const membership = { ...after.membership };
  const lanes = { ...after.lanes };
  for (const [id, sprintId] of Object.entries(saved.membership))
    if (hidden.has(id)) membership[id] = sprintId;
  for (const [id, lane] of Object.entries(saved.lanes)) {
    // Drawn on its own both times, its parent hidden: it keeps its lane for
    // when the parent is drawn again. Dragged out of a box, it loses it.
    const alone =
      drawn.has(id) &&
      !Object.hasOwn(before.lanes, id) &&
      !Object.hasOwn(after.lanes, id);
    if (hidden.has(id) || alone) lanes[id] = lane;
  }
  return { membership, rows: mergeRows(saved, before, after, hidden), lanes };
}
