import { type PointerEvent, useEffect, useRef, useState } from "react";
import type { Calendar } from "./calendar.js";
import { caughtUp } from "./caught-up.js";
import { clampDrag, type DragMode, type DragTarget } from "./drag-rules.js";
import { BOX_GRIP } from "./layout.js";
import type { Model } from "./model.js";
import type { Scale } from "./scale.js";

const EDGE = 6;
const CLICK_SLOP = 3;
// How long a saved draft may wait for Kaneo's data before the data wins.
export const SETTLE_MS = 5000;

export type CreateWhere =
  | { kind: "kid"; parentId: string }
  | { kind: "item"; sprintId: string | null };

export type Ghost = { start: number; end: number; top: number; height: number };

type Press =
  | {
      type: "drag";
      target: DragTarget;
      // The box highlighted when the drag is held back.
      container: string;
      x0: number;
      base: Model;
      draft: Model;
      moved: boolean;
    }
  | {
      type: "create";
      where: CreateWhere;
      from: number;
      to: number;
      bounds: { start: number; end: number } | null;
      top: number;
      height: number;
      x0: number;
      moved: boolean;
    }
  | { type: "open"; id: string; x0: number };

type Options = {
  model: Model | null;
  scale: Scale;
  calendar: Calendar;
  canEdit: boolean;
  onCommit: (before: Model, after: Model) => void;
  onCreate: (start: number, end: number, where: CreateWhere) => void;
  onOpen: (taskId: string) => void;
};

// The Sprint or parent box a new task is drawn inside, if any.
function boundsOf(model: Model, where: CreateWhere) {
  const box =
    where.kind === "item"
      ? model.frames.find((f) => f.id === where.sprintId)
      : [...model.frames.flatMap((f) => f.items), ...model.loose].find(
          (i) => i.id === where.parentId,
        );
  return box ? { start: box.start, end: box.end } : null;
}

const clampTo = (day: number, b: { start: number; end: number } | null) =>
  b ? Math.min(Math.max(day, b.start), b.end) : day;

export function useTimelineDrag(o: Options) {
  const press = useRef<Press | null>(null);
  const [draft, setDraft] = useState<Model | null>(null);
  // The last committed drag, and once saved, what stays drawn until Kaneo's
  // data shows it.
  const committed = useRef<{ base: Model; draft: Model } | null>(null);
  const [saved, setSaved] = useState<{ base: Model; draft: Model } | null>(
    null,
  );
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [hitId, setHitId] = useState<string | null>(null);

  // A past version is drawn read-only, and never under a saved drag.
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

  const dayAt = (svg: Element, clientX: number) =>
    o.scale.dayAt(clientX - svg.getBoundingClientRect().left);

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    const el = (e.target as Element).closest<SVGElement>("[data-hit]");
    // Start from what is drawn, which may be ahead of Kaneo's data.
    const model = drawn ?? o.model;
    if (!el || !model || e.button !== 0) return;
    const { hit, id = "", mode, frame, kind, container } = el.dataset;
    const rect = el.getBoundingClientRect();
    const svgTop = e.currentTarget.getBoundingClientRect().top;
    const edge: DragMode | null =
      rect.width > 3 * EDGE && e.clientX - rect.left < EDGE
        ? "start"
        : rect.width > 3 * EDGE && rect.right - e.clientX < EDGE
          ? "end"
          : null;

    // A sub-task is held by its parent; a row's move by its Sprint, and a
    // change of its own length by its sub-tasks.
    const drag = (target: DragTarget): Press => ({
      type: "drag",
      target,
      container:
        (kind === "kid" || target.mode === "move") && container
          ? container
          : id,
      x0: e.clientX,
      base: model,
      draft: model,
      moved: false,
    });
    const create = (where: CreateWhere): Press => {
      const bounds = boundsOf(model, where);
      const day = clampTo(dayAt(e.currentTarget, e.clientX), bounds);
      return {
        type: "create",
        where,
        from: day,
        to: day,
        bounds,
        top: rect.top - svgTop + 3,
        height: Math.min(rect.height - 6, 18),
        x0: e.clientX,
        moved: false,
      };
    };

    // People who may not edit only see bars and boxes, and open them.
    let next: Press;
    if (!o.canEdit) {
      next = { type: "open", id, x0: e.clientX };
    } else if (hit === "handle") {
      next = drag({ kind: "frame", id, mode: mode as DragMode });
    } else if (hit === "bar") {
      next = drag({
        kind: kind as "item" | "kid",
        id,
        mode: edge ?? "move",
      });
    } else if (hit === "box") {
      const onGrip = e.clientY - rect.top < BOX_GRIP;
      next =
        edge || onGrip
          ? drag({ kind: "item", id, mode: edge ?? "move" })
          : create({ kind: "kid", parentId: id });
    } else {
      // An empty row: a new task in its Sprint, or outside any.
      next = create({ kind: "item", sprintId: frame || null });
    }
    press.current = next;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const p = press.current;
    if (!p || p.type === "open") return;
    if (!p.moved && Math.abs(e.clientX - p.x0) < CLICK_SLOP) return;
    p.moved = true;
    if (p.type === "create") {
      p.to = clampTo(dayAt(e.currentTarget, e.clientX), p.bounds);
      setGhost({
        start: Math.min(p.from, p.to),
        end: Math.max(p.from, p.to),
        top: p.top,
        height: p.height,
      });
      return;
    }
    const n = Math.round((e.clientX - p.x0) / o.scale.pxPerDay);
    const result = clampDrag(p.base, p.target, n, o.calendar.shift);
    p.draft = result.model;
    setDraft(result.model);
    setHitId(result.applied !== n ? p.container : null);
  };

  const finish = (commit: boolean) => {
    const p = press.current;
    press.current = null;
    setHitId(null);
    setGhost(null);
    if (!p || !commit) {
      setDraft(null);
      return;
    }
    if (p.type === "open") {
      o.onOpen(p.id);
    } else if (p.type === "create") {
      if (p.moved)
        o.onCreate(Math.min(p.from, p.to), Math.max(p.from, p.to), p.where);
    } else if (!p.moved) {
      if (p.target.kind !== "frame") o.onOpen(p.target.id);
    } else {
      committed.current = { base: p.base, draft: p.draft };
      o.onCommit(p.base, p.draft);
      return; // the draft stays until the write lands
    }
    setDraft(null);
  };

  return {
    draft: drawn,
    // After the writes: a saved draft stays until Kaneo's data catches up;
    // a failed one goes, showing what Kaneo has.
    settle: (ok: boolean) => {
      setDraft(null);
      setSaved(ok ? committed.current : null);
    },
    ghost,
    hitId,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: () => finish(true),
      onPointerCancel: () => finish(false),
    },
  };
}
