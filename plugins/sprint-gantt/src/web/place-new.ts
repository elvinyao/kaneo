import { overlaps } from "./arrange.js";
import type { Calendar } from "./calendar.js";
import { allItems, type Model } from "./model.js";

export type NewWhere =
  | { kind: "item"; sprintId: string | null }
  | { kind: "kid"; parentId: string };

export type NewPlace = {
  start: number;
  end: number;
  // The row in its Sprint for an item; the lane in its parent for a sub-task.
  slot: number;
};

// Where a task made from the toolbar goes: from the later of today and the
// start of its Sprint (or parent). Top-level tasks take a new row at the
// bottom; sub-tasks take the first lane with room. A sub-task that would run
// past the end of a parent still running then is moved earlier to end with
// it, never before the parent starts; one under a parent already over keeps
// its start, since new work does not go in the past.
export function placeNew(
  model: Model,
  where: NewWhere,
  workdays: number,
  today: number,
  calendar: Calendar,
): NewPlace {
  const fit = (
    from: number,
    taken: { row: number; span: { id: string; start: number; end: number } }[],
    rows: number,
    within?: { start: number; end: number },
  ) => {
    let start = calendar.nextWork(from);
    if (
      within &&
      within.end >= start &&
      calendar.endOf(start, workdays) > within.end
    )
      start = Math.max(
        calendar.addWork(calendar.previousWork(within.end), 1 - workdays),
        calendar.nextWork(within.start),
      );
    const end = calendar.endOf(start, workdays);
    const bar = { id: "", start, end };
    let slot = 0;
    while (
      slot < rows &&
      taken.some((t) => t.row === slot && overlaps(t.span, bar))
    )
      slot++;
    return { start, end, slot };
  };
  if (where.kind === "kid") {
    const parent = allItems(model).find((i) => i.id === where.parentId);
    if (!parent) return fit(today, [], 0);
    return fit(
      Math.max(parent.start, today),
      parent.kids.map((k) => ({ row: k.lane, span: k })),
      parent.kids.length ? parent.lanes : 0,
      parent,
    );
  }
  const frame = model.frames.find((f) => f.id === where.sprintId);
  const start = calendar.nextWork(frame ? Math.max(frame.start, today) : today);
  return {
    start,
    end: calendar.endOf(start, workdays),
    slot: frame ? frame.rows : model.looseRows,
  };
}
