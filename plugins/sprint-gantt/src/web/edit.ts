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

// Where a moved task goes: its own row in a Sprint (null: below every
// Sprint), taking the place of the task there; or a lane of a parent's box.
// Either may change what the task is: a sub-task taken out of its box becomes
// a top-level task, and a task put in a box becomes that task's sub-task.
export type Place =
  | { frameId: string | null; row: number }
  | { parentId: string; lane: number };

export type Change =
  | { mode: "move"; start: number; place?: Place }
  | { mode: "start" | "end"; day: number };

type Span = { start: number; end: number };

export type Located =
  | { kind: "frame"; frame: Frame }
  | { kind: "item"; item: Item; frame: Frame | null }
  | { kind: "kid"; kid: Kid; item: Item };

// A task is found by its id, whether it is a sub-task now or not: a drag
// may have moved it in or out of a box.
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
      if (item.id === target.id) return { kind: "item", item, frame };
      const kid = item.kids.find((k) => k.id === target.id);
      if (kid) return { kind: "kid", kid, item };
    }
  }
  return null;
}

// Where a task sits now, as a Place; null for a Sprint or an unknown id.
export function placeOf(model: Model, id: string): Place | null {
  const at = locate(model, { kind: "item", id });
  if (!at || at.kind === "frame") return null;
  return at.kind === "item"
    ? { frameId: at.frame?.id ?? null, row: at.item.row }
    : { parentId: at.item.id, lane: at.kid.lane };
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

// No other sub-task on the lane of this one.
const laneFree = (kid: Kid, item: Item) =>
  !item.kids.some(
    (other) =>
      other.id !== kid.id && other.lane === kid.lane && overlaps(other, kid),
  );

// Whether a bar keeps every rule: inside its box, its own sub-tasks inside it,
// and, for a sub-task, no other one on its lane.
function valid(at: Located): boolean {
  switch (at.kind) {
    case "frame":
      return (
        at.frame.start <= at.frame.end &&
        at.frame.items.every((i) => within(i, at.frame))
      );
    case "item": {
      const { item, frame } = at;
      return (
        (!frame || within(item, frame)) &&
        item.kids.every((k) => within(k, item))
      );
    }
    case "kid":
      return within(at.kid, at.item) && laneFree(at.kid, at.item);
  }
}

const take = <T>(list: T[], x: T) => list.splice(list.indexOf(x), 1);

// Puts an item on a row of a group, before the item there; rows renumber.
function insert(items: Item[], item: Item, row: number) {
  items.sort((a, b) => a.row - b.row);
  items.splice(Math.min(Math.max(row, 0), items.length), 0, item);
  items.forEach((x, i) => {
    x.row = i;
  });
}

// Moves a task to a place, making it a sub-task or a top-level task as the
// place asks. Returns where it is now, or null when it cannot go there.
function relocate(
  model: Model,
  at: Exclude<Located, { kind: "frame" }>,
  place: Place,
): Exclude<Located, { kind: "frame" }> | null {
  if ("row" in place) {
    const to = place.frameId
      ? model.frames.find((f) => f.id === place.frameId)
      : null;
    if (to === undefined) return null;
    let item: Item;
    if (at.kind === "kid") {
      take(at.item.kids, at.kid);
      const { lane: _, ...bar } = at.kid;
      item = { ...bar, row: 0, kids: [], lanes: 1 };
    } else {
      item = at.item;
      take(itemsOf(model, at.frame), item);
    }
    insert(itemsOf(model, to), item, place.row);
    return { kind: "item", item, frame: to };
  }
  const parent = allItems(model).find((i) => i.id === place.parentId);
  // Only two task levels: a task with sub-tasks stays on top.
  if (!parent || (at.kind === "item" && at.item.kids.length > 0)) return null;
  let kid: Kid;
  if (at.kind === "item") {
    if (at.item === parent) return null;
    take(itemsOf(model, at.frame), at.item);
    const { row: _, kids: __, lanes: ___, ...bar } = at.item;
    kid = { ...bar, lane: 0 };
    parent.kids.push(kid);
  } else {
    kid = at.kid;
    if (at.item !== parent) {
      take(at.item.kids, kid);
      parent.kids.push(kid);
    }
  }
  kid.lane = place.lane;
  return { kind: "kid", kid, item: parent };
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

const holder = (at: Located) =>
  at.kind === "kid"
    ? `k:${at.item.id}`
    : at.kind === "item"
      ? `i:${at.frame?.id ?? ""}`
      : `f:${at.frame.id}`;

// The model after one change, or null when the change breaks a rule. A bar
// that already breaks its box (dates edited outside the gantt) may still be
// moved within it, or into a box that holds it, so it can be pulled back in.
export function applyChange(
  model: Model,
  target: Target,
  change: Change,
  calendar: Calendar,
): Model | null {
  const next = structuredClone(model);
  let at = locate(next, target);
  if (!at) return null;
  const strict = valid(at);
  const fromHolder = holder(at);
  if (at.kind === "frame") {
    if (change.mode === "move") return null;
    if (change.mode === "start") at.frame.start = change.day;
    else at.frame.end = change.day;
  } else {
    const bar = at.kind === "item" ? at.item : at.kid;
    if (change.mode !== "move") {
      resize(calendar, bar, change.mode, change.day);
    } else {
      // A move that keeps the start (up or down only) keeps every date, even
      // a start on a day off.
      const moved =
        change.start === bar.start ? 0 : moveBar(calendar, bar, change.start);
      if (at.kind === "item" && moved !== 0) {
        for (const kid of at.item.kids) {
          moveBar(
            calendar,
            kid,
            calendar.addWork(calendar.nextWork(kid.start), moved),
          );
        }
      }
      if (change.place) {
        const placed = relocate(next, at, change.place);
        if (!placed) return null;
        at = placed;
      }
    }
  }
  // A bar pulled back from outside its box still may not land on another,
  // nor enter a different box whose dates do not hold it.
  const ok =
    strict || holder(at) !== fromHolder
      ? valid(at)
      : at.kind !== "kid" || laneFree(at.kid, at.item);
  if (!ok) return null;
  settle(next);
  return next;
}

// The change closest to `change` that keeps every rule, between where the
// bar was (or its edge, when stretched) and where it was asked to go. A drag
// past a limit then stops at the limit, not wherever the pointer last was in
// bounds. Null when even the bar's own place breaks a rule there.
export function nearestValid(
  model: Model,
  target: Target,
  change: Change,
  calendar: Calendar,
): Model | null {
  const at = locate(model, target);
  if (!at) return null;
  const bar =
    at.kind === "frame" ? at.frame : at.kind === "item" ? at.item : at.kid;
  const asked = change.mode === "move" ? change.start : change.day;
  const origin = change.mode === "end" ? bar.end : bar.start;
  const sign = Math.sign(asked - origin);
  const attempt = (steps: number) =>
    applyChange(
      model,
      target,
      change.mode === "move"
        ? { ...change, start: origin + sign * steps }
        : { ...change, day: origin + sign * steps },
      calendar,
    );
  // Binary search for the farthest step that still keeps the rules.
  let best = attempt(0);
  if (!best) return null;
  let low = 0;
  let high = Math.abs(asked - origin);
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    const tried = attempt(middle);
    if (tried) {
      low = middle;
      best = tried;
    } else high = middle;
  }
  return best;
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
