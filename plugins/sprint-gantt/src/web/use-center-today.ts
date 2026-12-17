import { type RefObject, useEffect, useRef } from "react";
import type { Hide } from "./calendar.js";
import type { Scale, ViewScale } from "./scale.js";

type Options = {
  canvasRef: RefObject<HTMLDivElement | null>;
  // Whether the timeline is drawn.
  ready: boolean;
  scale: Scale;
  now: number;
  view: ViewScale;
  hide: Hide;
};

// Today in the middle when the gantt opens, or when the scale or the hidden
// days change, since both move every day along the timeline. Returns the
// toolbar's scroll: back to today (null) or a page left or right.
export function useCenterToday({
  canvasRef,
  ready,
  scale,
  now,
  view,
  hide,
}: Options) {
  const scrollTo = (delta: number | null) => {
    const el = canvasRef.current;
    if (!el) return;
    if (delta === null) el.scrollLeft = scale.x(now) - el.clientWidth / 2;
    else
      el.scrollBy({ left: delta * el.clientWidth * 0.8, behavior: "smooth" });
  };
  const centerOn = useRef(scrollTo);
  centerOn.current = scrollTo;
  useEffect(() => {
    if (ready) centerOn.current(null);
  }, [ready, view, hide.weekends, hide.holidays]);
  return scrollTo;
}
