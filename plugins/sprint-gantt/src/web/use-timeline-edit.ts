import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Calendar } from "./calendar.js";
import { caughtUp } from "./caught-up.js";
import {
  applyChange,
  type Change,
  type Located,
  locate,
  type Place,
  type Target,
} from "./edit.js";
import { isKey, keyChanges } from "./keyboard.js";
import { boxAt, type Layout, laneAt, rowAt } from "./layout.js";
import type { Model } from "./model.js";
import type { Scale } from "./scale.js";

const CLICK_SLOP = 3;
// How long a saved draft may wait for Kaneo's data before the data wins.
export const SETTLE_MS = 5000;

type Press = {
  target: Target;
  mode: "move" | "start" | "end";
  // The Sprint or box highlighted when the drag is held back.
  container: string;
  x0: number;
  y0: number;
  localX0: number;
  base: Model;
  // The box that gets an empty lane to drop into, once the drag starts.
  lane: string | null;
  // The layout the drag started on, with that empty lane.
  layout: Layout;
  draft: Model;
  moved: boolean;
};

type Options = {
  model: Model | null;
  scale: Scale;
  calendar: Calendar;
  canEdit: boolean;
  collapsed: ReadonlySet<string>;
  // The layout drawn, with an empty lane in the box of `laneOf`.
  layoutOf: (model: Model, laneOf: string | null) => Layout;
  onCommit: (before: Model, after: Model) => void;
  onOpen: (taskId: string) => void;
};

const same = (a: Model, b: Model) => JSON.stringify(a) === JSON.stringify(b);

// A pressed task is always in the model it was drawn from.
const find = (model: Model, target: Target) => locate(model, target) as Located;

// What holds a moved task: a sub-task's parent, else its Sprint, if any.
function containerOf(model: Model, target: Target) {
  const at = find(model, target);
  if (at.kind === "kid") return at.item.id;
  // Sprints are never moved, only stretched, so this is a task.
  const { frame } = at as Extract<Located, { kind: "item" }>;
  return frame ? frame.id : target.id;
}

type TaskAt = Exclude<Located, { kind: "frame" }>;

// Where a dragged task would go at height y: a lane of the box under the
// pointer (a task with sub-tasks never goes in a box), else a row. Over a
// Sprint's header or a folded Sprint it stays where it is.
function placeAt(layout: Layout, y: number, at: TaskAt): Place | undefined {
  const box = boxAt(layout, y);
  const fits =
    box &&
    (at.kind === "kid" ||
      (box.item.id !== at.item.id && at.item.kids.length === 0));
  if (fits) return { parentId: box.item.id, lane: laneAt(box, y) };
  return rowAt(layout, y) ?? undefined;
}

// What to highlight when a move is held back: the box or Sprint it was
// going into (null for below every Sprint), else what holds it now.
const holderOf = (change: Change, fallback: string) =>
  change.mode === "move" && change.place
    ? "parentId" in change.place
      ? change.place.parentId
      : change.place.frameId
    : fallback;

// Click or press selects; dragging moves, stretches or re-rows the task;
// double-click or Enter opens it; arrow keys edit the selected task.
export function useTimelineEdit(o: Options) {
  const press = useRef<Press | null>(null);
  const [draft, setDraft] = useState<Model | null>(null);
  // The box a sub-task is dragged in, which shows an empty lane to drop into.
  const [laneOf, setLaneOf] = useState<string | null>(null);
  const [selected, setSelected] = useState<Target | null>(null);
  // The last committed edit, and once saved, what stays drawn until Kaneo's
  // data shows it.
  const committed = useRef<{ base: Model; draft: Model } | null>(null);
  const [saved, setSaved] = useState<{ base: Model; draft: Model } | null>(
    null,
  );
  const [hitId, setHitId] = useState<string | null>(null);
  // The task last pressed. Pointer capture sends the double-click to the
  // svg itself, so it cannot tell which bar it was on.
  const pressed = useRef<string | null>(null);

  // A past version is drawn read-only, and never under a saved edit.
  useEffect(() => {
    if (!saved) return;
    if (!o.canEdit || (o.model && caughtUp(o.model, saved.base, saved.draft)))
      setSaved(null);
  }, [o.model, o.canEdit, saved]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [saved]);
  const drawn = draft ?? (o.canEdit ? saved?.draft : null) ?? null;
  // Start from what is drawn, which may be ahead of Kaneo's data.
  const current = () => drawn ?? o.model;

  const commit = (base: Model, next: Model) => {
    committed.current = { base, draft: next };
    setDraft(next);
    o.onCommit(base, next);
  };

  const local = (e: { clientX: number; clientY: number }, svg: Element) => {
    const box = svg.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    const el = (e.target as Element).closest<SVGElement>("[data-hit]");
    const model = current();
    if (e.button !== 0 || !model) return;
    const { hit, id = "", kind = "item", mode } = el?.dataset ?? {};
    pressed.current = el && kind !== "frame" && hit !== "handle" ? id : null;
    if (!el) {
      setSelected(null);
      return;
    }
    const target = { kind: kind as Target["kind"], id };
    if (target.kind !== "frame") setSelected({ kind: target.kind, id });
    if (!o.canEdit) return;
    const pressMode =
      hit === "handle" ? (mode as "start" | "end") : ("move" as const);
    // Only a Sprint's handles are hit, never its body.
    const container = pressMode === "move" ? containerOf(model, target) : id;
    // A sub-task gets a spare lane in its parent while it moves. It shows
    // only once the pointer moves: a click must not resize the box.
    const lane =
      pressMode === "move" && target.kind === "kid" ? container : null;
    press.current = {
      target,
      mode: pressMode,
      container,
      x0: e.clientX,
      y0: e.clientY,
      localX0: local(e, e.currentTarget).x,
      base: model,
      lane,
      layout: o.layoutOf(model, lane),
      draft: model,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const changeFor = (p: Press, x: number, y: number): Change => {
    if (p.mode !== "move") {
      // The day edge nearest the pointer. A handle sits on a day's border, so
      // counting days from where it was grabbed could jump a day.
      const half = o.scale.pxPerDay / 2;
      return {
        mode: p.mode,
        day: o.scale.dayAt(p.mode === "start" ? x + half : x - half),
      };
    }
    // Sprints are never moved, only stretched, so this is a task.
    const at = find(p.base, p.target) as TaskAt;
    const bar = at.kind === "kid" ? at.kid : at.item;
    return {
      mode: "move",
      start: o.scale.shift(bar.start, p.localX0, x),
      place: placeAt(p.layout, y, at),
    };
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const p = press.current;
    if (!p) return;
    const still =
      Math.abs(e.clientX - p.x0) < CLICK_SLOP &&
      Math.abs(e.clientY - p.y0) < CLICK_SLOP;
    if (!p.moved && still) return;
    p.moved = true;
    setLaneOf(p.lane);
    const { x, y } = local(e, e.currentTarget);
    const change = changeFor(p, x, y);
    const next = applyChange(p.base, p.target, change, o.calendar);
    // Held back: stay at the last good place and show what holds it.
    if (!next) {
      setHitId(holderOf(change, p.container));
      return;
    }
    p.draft = next;
    setDraft(next);
    setHitId(null);
  };
  const finish = (keep: boolean) => {
    const p = press.current;
    press.current = null;
    setHitId(null);
    setLaneOf(null);
    if (!p || !keep || !p.moved || same(p.base, p.draft)) {
      setDraft(null);
      return;
    }
    commit(p.base, p.draft);
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "Escape") {
      setSelected(null);
      return;
    }
    const model = current();
    if (!selected || !model || press.current) return;
    if (e.key === "Enter") {
      e.preventDefault();
      o.onOpen(selected.id);
      return;
    }
    if (!o.canEdit || !isKey(e.key)) return;
    e.preventDefault();
    const tries = keyChanges(
      model,
      selected,
      e.key,
      e.shiftKey,
      o.calendar,
      o.collapsed,
    );
    for (const change of tries) {
      const next = applyChange(model, selected, change, o.calendar);
      if (!next) {
        setHitId(containerOf(model, selected));
        return;
      }
      if (!same(model, next)) {
        setHitId(null);
        commit(model, next);
        return;
      }
    }
  };

  // A move from the left column: the task keeps its dates.
  const moveTo = (target: Target, place: Place) => {
    const model = current() as Model;
    const at = find(model, target) as TaskAt;
    const change: Change = {
      mode: "move",
      start: (at.kind === "kid" ? at.kid : at.item).start,
      place,
    };
    const next = applyChange(model, target, change, o.calendar);
    if (!next) {
      setHitId(holderOf(change, containerOf(model, target)));
      return;
    }
    setHitId(null);
    if (!same(model, next)) commit(model, next);
  };

  const onDoubleClick = () => {
    if (pressed.current) o.onOpen(pressed.current);
  };

  return {
    draft: drawn,
    laneOf,
    moveTo,
    selectedId: selected?.id ?? null,
    clearSelection: () => setSelected(null),
    hitId,
    // After the writes: a saved edit stays until Kaneo's data catches up;
    // a failed one goes, showing what Kaneo has.
    settle: (ok: boolean) => {
      setDraft(null);
      setSaved(ok ? committed.current : null);
    },
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: () => finish(true),
      onPointerCancel: () => finish(false),
      onDoubleClick,
      onKeyDown,
    },
  };
}
