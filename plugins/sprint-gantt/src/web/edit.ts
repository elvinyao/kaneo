import { overlaps } from "./arrange.js";
import type { Calendar } from "./calendar.js";
import {
  allItems,
  type Bar,
  type Frame,
  type Item,
  type Kid,
  type Model,
  placeItems,
} from "./model.js";

export type Target = { kind: "frame" | "item" | "kid"; id: string };

// Where a moved item or sub-task goes: a Sprint (null: below every Sprint)
// and a row there, or a lane of its parent.
export type Place = { frameId: string | null; row: number } | { lane: number };

export type Change =
  | { mode: "move"; start: number; place?: Place }
  | { mode: "start" | "end"; day: number };

type Span = { start: number; end: number };

export type Located =
  | { kind: "frame"; frame: Frame }
  | { kind: "item"; item: Item; frame: Frame | null }
  | { kind: "kid"; kid: Kid; item: Item };

export function locate(model: Model, target: Target): Located | null {
  if (target.kind === "frame") {
    const frame = model.frames.find((f) => f.id === target.id);
    return frame ? { kind: "frame", frame } : null;
  }
  const groups: [Frame | null, Item[]][] = [
    ...model.frames.map((f): [Frame, Item[]] => [f, f.items]),
    [null, model.loose],
  ];
  for (const [frame, items] of groups) {
    for (const item of items) {
      if (target.kind === "item" && item.id === target.id)
        return { kind: "item", item, frame };
      const kid = item.kids.find((k) => k.id === target.id);
      if (target.kind === "kid" && kid) return { kind: "kid", kid, item };
    }
  }
  return null;
}

const within = (inner: Span, outer: Span) =>
  outer.start <= inner.start && inner.end <= outer.end;

const itemsOf = (model: Model, frame: Frame | null) =>
  frame ? frame.items : model.loose;

// Signed working days from `a` to `b`.
function workDiff(calendar: Calendar, a: number, b: number) {
  if (a === b) return 0;
  const sign = Math.sign(b - a);
  const [from, to] = sign > 0 ? [a + 1, b] : [b + 1, a];
  let count = 0;
  for (let day = from; day <= to; day++) if (!calendar.isOff(day)) count++;
  return sign * count;
}

// Moves a bar to start on `start` (or the next working day), keeping its
// working days; returns how many working days it moved.
function moveBar(calendar: Calendar, bar: Bar, start: number) {
  const length = calendar.workdays(bar.start, bar.end);
  const from = calendar.nextWork(bar.start);
  bar.start = calendar.nextWork(start);
  bar.end = calendar.endOf(bar.start, length);
  return workDiff(calendar, from, bar.start);
}

function resize(
  calendar: Calendar,
  bar: Span,
  mode: "start" | "end",
  day: number,
) {
  if (mode === "start") bar.start = Math.min(calendar.nextWork(day), bar.end);
  else bar.end = Math.max(calendar.previousWork(day), bar.start);
}

// Whether a bar keeps every rule: inside its box, its own sub-tasks inside it,
// and no other bar on its row.
function valid(model: Model, at: Located): boolean {
  switch (at.kind) {
    case "frame":
      return (
        at.frame.start <= at.frame.end &&
        at.frame.items.every((i) => within(i, at.frame))
      );
    case "item": {
      const { item, frame } = at;
      const row = itemsOf(model, frame).filter(
        (other) => other.id !== item.id && other.row === item.row,
      );
      return (
        (!frame || within(item, frame)) &&
        item.kids.every((k) => within(k, item)) &&
        !row.some((other) => overlaps(other, item))
      );
    }
    case "kid": {
      const { kid, item } = at;
      return (
        within(kid, item) &&
        !item.kids.some(
          (other) =>
            other.id !== kid.id &&
            other.lane === kid.lane &&
            overlaps(other, kid),
        )
      );
    }
  }
}

// Puts an item in another Sprint or row, or a sub-task in another lane.
function relocate(model: Model, at: Located, place: Place) {
  if (at.kind === "kid" && "lane" in place) {
    at.kid.lane = place.lane;
  } else if (at.kind === "item" && "row" in place) {
    const to = place.frameId
      ? model.frames.find((f) => f.id === place.frameId)
      : null;
    if (to !== undefined && to !== at.frame) {
      const from = itemsOf(model, at.frame);
      from.splice(from.indexOf(at.item), 1);
      itemsOf(model, to).push(at.item);
      at.frame = to;
    }
    at.item.row = place.row;
  }
}

// Closes up empty rows and lanes after a change, keeping everyone's place.
function settle(model: Model) {
  const rows = Object.fromEntries(allItems(model).map((i) => [i.id, i.row]));
  const lanes = Object.fromEntries(
    allItems(model).flatMap((i) => i.kids.map((k) => [k.id, k.lane])),
  );
  for (const frame of model.frames)
    frame.rows = placeItems(frame.items, rows, lanes);
  model.looseRows = placeItems(model.loose, rows, lanes);
}

// The model after one change, or null when the change breaks a rule. A bar
// that already breaks its box (dates edited outside the gantt) may still be
// moved anywhere, so it can be pulled back in.
export function applyChange(
  model: Model,
  target: Target,
  change: Change,
  calendar: Calendar,
): Model | null {
  const next = structuredClone(model);
  const at = locate(next, target);
  if (!at) return null;
  const strict = valid(next, at);
  if (at.kind === "frame") {
    if (change.mode === "move") return null;
    if (change.mode === "start") at.frame.start = change.day;
    else at.frame.end = change.day;
  } else {
    const bar = at.kind === "item" ? at.item : at.kid;
    if (change.mode === "move") {
      const moved = moveBar(calendar, bar, change.start);
      if (at.kind === "item") {
        for (const kid of at.item.kids) {
          moveBar(
            calendar,
            kid,
            calendar.addWork(calendar.nextWork(kid.start), moved),
          );
        }
      }
      if (change.place) relocate(next, at, change.place);
    } else {
      resize(calendar, bar, change.mode, change.day);
    }
  }
  const ok = strict
    ? valid(next, at)
    : at.kind === "frame" || noOverlap(next, at);
  if (!ok) return null;
  settle(next);
  return next;
}

// A bar pulled back from outside its box still may not land on another.
function noOverlap(model: Model, at: Exclude<Located, { kind: "frame" }>) {
  if (at.kind === "kid") {
    return !at.item.kids.some(
      (o) =>
        o.id !== at.kid.id && o.lane === at.kid.lane && overlaps(o, at.kid),
    );
  }
  return !itemsOf(model, at.frame).some(
    (o) => o.id !== at.item.id && o.row === at.item.row && overlaps(o, at.item),
  );
}

// Ids of bars that sit outside their period box or Sprint frame.
export function outOfBounds(model: Model): Set<string> {
  const ids = new Set<string>();
  const check = (items: Item[], frame: Frame | null) => {
    for (const item of items) {
      if (frame && !within(item, frame)) ids.add(item.id);
      for (const kid of item.kids) if (!within(kid, item)) ids.add(kid.id);
    }
  };
  for (const frame of model.frames) check(frame.items, frame);
  check(model.loose, null);
  return ids;
}

// Ids of the period boxes and Sprint frames that an out-of-bounds bar spills
// out of; they are flagged along with the bar.
export function overflowingBoxes(model: Model): Set<string> {
  const ids = new Set<string>();
  for (const frame of model.frames) {
    if (frame.items.some((item) => !within(item, frame))) ids.add(frame.id);
  }
  for (const item of allItems(model)) {
    if (item.kids.some((kid) => !within(kid, item))) ids.add(item.id);
  }
  return ids;
}
