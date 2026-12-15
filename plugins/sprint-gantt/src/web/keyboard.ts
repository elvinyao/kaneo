import type { Calendar } from "./calendar.js";
import { type Change, locate, type Target } from "./edit.js";
import type { Model } from "./model.js";

export type Key = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
export const isKey = (key: string): key is Key =>
  key === "ArrowLeft" ||
  key === "ArrowRight" ||
  key === "ArrowUp" ||
  key === "ArrowDown";

// Every place an item can go, top to bottom: each row of each open Sprint,
// plus a new row at its bottom, then the same below every Sprint. Going to a
// row takes the place of the task there.
function slots(model: Model, collapsed: ReadonlySet<string>) {
  const groups = [
    ...model.frames
      .filter((f) => !collapsed.has(f.id))
      .map((f) => ({ frameId: f.id as string | null, rows: f.rows })),
    { frameId: null, rows: model.looseRows },
  ];
  return groups.flatMap(({ frameId, rows }) =>
    Array.from({ length: rows + 1 }, (_, row) => ({ frameId, row })),
  );
}

// What an arrow key may do to the selected task, nearest first. ← → move it
// one working day (with Shift: its end); ↑ ↓ try each row in turn, so a row
// that would change nothing is skipped.
export function keyChanges(
  model: Model,
  target: Target,
  key: Key,
  shift: boolean,
  calendar: Calendar,
  collapsed: ReadonlySet<string>,
): Change[] {
  const at = locate(model, target);
  if (!at || at.kind === "frame") return [];
  const bar = at.kind === "item" ? at.item : at.kid;
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const by = key === "ArrowLeft" ? -1 : 1;
    return shift
      ? [
          {
            mode: "end",
            day: calendar.addWork(calendar.previousWork(bar.end), by),
          },
        ]
      : [
          {
            mode: "move",
            start: calendar.addWork(calendar.nextWork(bar.start), by),
          },
        ];
  }
  const down = key === "ArrowDown";
  if (at.kind === "kid") {
    const lanes = Array.from({ length: at.item.lanes + 1 }, (_, lane) => lane);
    const next = down
      ? lanes.filter((l) => l > at.kid.lane)
      : lanes.filter((l) => l < at.kid.lane).reverse();
    return next.map((lane) => ({
      mode: "move",
      start: bar.start,
      place: { parentId: at.item.id, lane },
    }));
  }
  const all = slots(model, collapsed);
  const here = all.findIndex(
    (s) => s.frameId === (at.frame?.id ?? null) && s.row === at.item.row,
  );
  const next = down
    ? all.slice(here + 1)
    : all.slice(0, Math.max(here, 0)).reverse();
  return next.map((place) => ({ mode: "move", start: bar.start, place }));
}
