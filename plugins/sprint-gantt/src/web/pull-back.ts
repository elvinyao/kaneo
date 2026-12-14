import type { Bar, Frame, Item, Model } from "./model.js";

type Span = { start: number; end: number };

// Move a bar into its box keeping its length; shorten it only if it is longer
// than the box.
function fit(bar: Bar | Item, box: Span) {
  const length = bar.end - bar.start;
  if (length > box.end - box.start) {
    bar.start = box.start;
    bar.end = box.end;
    return;
  }
  const shift =
    bar.start < box.start
      ? box.start - bar.start
      : bar.end > box.end
        ? box.end - bar.end
        : 0;
  bar.start += shift;
  bar.end += shift;
}

// Every bar back inside its period box or Sprint frame. Parents move first,
// so sub-tasks are then fitted into where their parent ended up.
export function pullBack(model: Model): Model {
  const next = structuredClone(model);
  const place = (items: Item[], frame: Frame | null) => {
    for (const item of items) {
      if (frame) {
        const before = item.start;
        fit(item, frame);
        const moved = item.start - before;
        for (const kid of item.kids) {
          kid.start += moved;
          kid.end += moved;
        }
      }
      for (const kid of item.kids) fit(kid, item);
    }
  };
  for (const frame of next.frames) place(frame.items, frame);
  place(next.loose, null);
  return next;
}
