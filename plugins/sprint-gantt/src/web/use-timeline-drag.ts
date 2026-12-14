import { type PointerEvent, useRef, useState } from "react";
import type { Calendar } from "./calendar.js";
import { clampDrag, type DragMode, type DragTarget } from "./drag-rules.js";
import { BOX_GRIP } from "./layout.js";
import type { Model } from "./model.js";
import type { Scale } from "./scale.js";

const EDGE = 6;
const CLICK_SLOP = 3;

export type CreateWhere =
  | { kind: "kid"; parentId: string }
  | { kind: "item"; sprintId: string | null };

export type Ghost = { start: number; end: number; top: number; height: number };

type Press =
  | {
      type: "drag";
      target: DragTarget;
      x0: number;
      base: Model;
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

// The box a dragged bar is held inside, highlighted when the drag is clamped.
function containerOf(model: Model, target: DragTarget): string {
  if (target.kind === "frame") return target.id;
  for (const frame of [...model.frames, { id: null, items: model.loose }]) {
    for (const item of frame.items) {
      if (target.kind === "item" && item.id === target.id) {
        return target.mode === "move" ? (frame.id ?? item.id) : item.id;
      }
      if (item.kids.some((k) => k.id === target.id)) return item.id;
    }
  }
  return target.id;
}

function boundsOf(model: Model, where: CreateWhere) {
  if (where.kind === "item") {
    const frame = model.frames.find((f) => f.id === where.sprintId);
    return frame ? { start: frame.start, end: frame.end } : null;
  }
  for (const item of [
    ...model.frames.flatMap((f) => f.items),
    ...model.loose,
  ]) {
    if (item.id === where.parentId) return { start: item.start, end: item.end };
  }
  return null;
}

const clampTo = (day: number, b: { start: number; end: number } | null) =>
  b ? Math.min(Math.max(day, b.start), b.end) : day;

export function useTimelineDrag(o: Options) {
  const press = useRef<Press | null>(null);
  const latest = useRef<Model | null>(null);
  const [draft, setDraft] = useState<Model | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [hitId, setHitId] = useState<string | null>(null);

  const dayAt = (svg: Element, clientX: number) => {
    const x = clientX - svg.getBoundingClientRect().left;
    const i = Math.floor(x / o.scale.pxPerDay);
    const days = o.scale.days;
    return days[Math.min(Math.max(i, 0), days.length - 1)] ?? 0;
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    const el = (e.target as Element).closest<SVGElement>("[data-hit]");
    if (!el || !o.model || e.button !== 0) return;
    const { hit = "", id = "", mode, frame } = el.dataset;
    const rect = el.getBoundingClientRect();
    const svgTop = e.currentTarget.getBoundingClientRect().top;
    const edge: DragMode | null =
      rect.width > 3 * EDGE && e.clientX - rect.left < EDGE
        ? "start"
        : rect.width > 3 * EDGE && rect.right - e.clientX < EDGE
          ? "end"
          : null;

    let next: Press | null = null;
    if (!o.canEdit) {
      if (hit === "bar" || hit === "box")
        next = { type: "open", id, x0: e.clientX };
    } else if (hit === "handle") {
      next = drag({ kind: "frame", id, mode: mode as DragMode });
    } else if (hit === "bar") {
      next = drag({
        kind: el.dataset.kind as "item" | "kid",
        id,
        mode: edge ?? "move",
      });
    } else if (hit === "box") {
      const onGrip = e.clientY - rect.top < BOX_GRIP;
      next =
        edge || onGrip
          ? drag({ kind: "item", id, mode: edge ?? "move" })
          : create({ kind: "kid", parentId: id }, rect, svgTop);
    } else if (hit === "blank") {
      next = create({ kind: "item", sprintId: frame || null }, rect, svgTop);
    }
    if (!next) return;
    press.current = next;
    e.currentTarget.setPointerCapture(e.pointerId);

    function drag(target: DragTarget): Press | null {
      return o.model
        ? { type: "drag", target, x0: e.clientX, base: o.model, moved: false }
        : null;
    }
    function create(where: CreateWhere, r: DOMRect, top: number): Press | null {
      if (!o.model) return null;
      const bounds = boundsOf(o.model, where);
      const day = clampTo(dayAt(e.currentTarget, e.clientX), bounds);
      return {
        type: "create",
        where,
        from: day,
        to: day,
        bounds,
        top: r.top - top + 3,
        height: Math.min(r.height - 6, 18),
        x0: e.clientX,
        moved: false,
      };
    }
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
    latest.current = result.model;
    setDraft(result.model);
    setHitId(result.applied !== n ? containerOf(p.base, p.target) : null);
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
    } else if (latest.current) {
      o.onCommit(p.base, latest.current);
      return; // the draft stays until the write lands
    }
    setDraft(null);
  };

  return {
    draft,
    clearDraft: () => setDraft(null),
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
