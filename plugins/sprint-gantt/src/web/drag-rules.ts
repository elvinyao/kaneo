import type { Bar, Frame, Item, Model } from "./model.js";

export type DragMode = "move" | "start" | "end";
export type DragTarget = {
  kind: "frame" | "item" | "kid";
  id: string;
  mode: DragMode;
};
export type Shift = (day: number, n: number) => number;

type Located =
  | { kind: "frame"; frame: Frame }
  | { kind: "item"; item: Item; frame: Frame | null }
  | { kind: "kid"; kid: Bar; item: Item };

function locate(model: Model, target: DragTarget): Located | null {
  const groups: [Frame | null, Item[]][] = [
    ...model.frames.map((f): [Frame, Item[]] => [f, f.items]),
    [null, model.loose],
  ];
  if (target.kind === "frame") {
    const frame = model.frames.find((f) => f.id === target.id);
    return frame ? { kind: "frame", frame } : null;
  }
  for (const [frame, items] of groups) {
    for (const item of items) {
      if (target.kind === "item" && item.id === target.id) {
        return { kind: "item", item, frame };
      }
      const kid = item.kids.find((k) => k.id === target.id);
      if (target.kind === "kid" && kid) return { kind: "kid", kid, item };
    }
  }
  return null;
}

const within = (inner: Bar, outer: { start: number; end: number }) =>
  outer.start <= inner.start && inner.end <= outer.end;

function isValid(at: Located, mode: DragMode): boolean {
  switch (at.kind) {
    case "frame":
      return (
        at.frame.start <= at.frame.end &&
        at.frame.items.every((i) => within(i, at.frame))
      );
    case "item":
      return (
        at.item.start <= at.item.end &&
        (!at.frame || within(at.item, at.frame)) &&
        (mode === "move" || at.item.kids.every((k) => within(k, at.item)))
      );
    case "kid":
      return at.kid.start <= at.kid.end && within(at.kid, at.item);
  }
}

function moveBar(bar: Bar | Frame, mode: DragMode, n: number, shift: Shift) {
  if (mode !== "end") bar.start = shift(bar.start, n);
  if (mode !== "start") bar.end = shift(bar.end, n);
}

// Apply a drag of `n` visible days, or return null when it breaks a frame.
// Dates that already break their frame (edited outside the gantt) may still be
// dragged freely, so people can pull them back in.
export function applyDrag(
  model: Model,
  target: DragTarget,
  n: number,
  shift: Shift,
): Model | null {
  const before = locate(model, target);
  if (!before) return null;
  const strict = isValid(before, target.mode);

  const next = structuredClone(model);
  const at = locate(next, target);
  if (!at) return null;
  if (at.kind === "frame") moveBar(at.frame, target.mode, n, shift);
  if (at.kind === "kid") moveBar(at.kid, target.mode, n, shift);
  if (at.kind === "item") {
    moveBar(at.item, target.mode, n, shift);
    if (target.mode === "move") {
      for (const kid of at.item.kids) moveBar(kid, "move", n, shift);
    }
  }
  const box =
    at.kind === "frame" ? at.frame : at.kind === "kid" ? at.kid : at.item;
  const ok = strict ? isValid(at, target.mode) : box.start <= box.end;
  return ok ? next : null;
}

// The largest drag toward `n` that keeps every frame rule.
export function clampDrag(
  model: Model,
  target: DragTarget,
  n: number,
  shift: Shift,
): { model: Model; applied: number } {
  for (let m = n; m !== 0; m -= Math.sign(m)) {
    const next = applyDrag(model, target, m, shift);
    if (next) return { model: next, applied: m };
  }
  return { model, applied: 0 };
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
  for (const item of [
    ...model.frames.flatMap((f) => f.items),
    ...model.loose,
  ]) {
    if (item.kids.some((kid) => !within(kid, item))) ids.add(item.id);
  }
  return ids;
}

// Task date changes between two models, for writing back to Kaneo.
export function changedTasks(before: Model, after: Model) {
  const bars = (m: Model) =>
    [...m.frames.flatMap((f) => f.items), ...m.loose].flatMap((item) => [
      item,
      ...item.kids,
    ]);
  const old = new Map(bars(before).map((b) => [b.id, b]));
  return bars(after)
    .filter(
      (b) => old.get(b.id)?.start !== b.start || old.get(b.id)?.end !== b.end,
    )
    .map(({ id, start, end }) => ({ id, start, end }));
}
