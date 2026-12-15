import type { KeyboardEventHandler, PointerEventHandler } from "react";
import type { Calendar } from "./calendar.js";
import { Handles } from "./handles.js";
import {
  BOX_HEAD,
  LANE_HEIGHT,
  type Layout,
  laneY,
  stripOf,
} from "./layout.js";
import type { Bar } from "./model.js";
import { headerTicks, type Scale, type ViewScale } from "./scale.js";
import { TaskBar } from "./task-bar.js";
import { TimelineGrid } from "./timeline-grid.js";

export type Kind = "theme" | "adhoc" | "other";

// How each bar looks, decided by the view from Kaneo's data and the plan.
export type Look = {
  workdays: (bar: Bar) => number;
  fill: (bar: Bar) => string;
  owner: (bar: Bar) => string | null;
  kind: (taskId: string) => Kind;
};

type Props = {
  layout: Layout;
  scale: Scale;
  view: ViewScale;
  calendar: Calendar;
  today: number;
  look: Look;
  flagged: ReadonlySet<string>;
  hitId: string | null;
  selectedId: string | null;
  // The task being dragged; its row or lane is lit.
  movingId: string | null;
  editable: boolean;
  label: string;
  weekdays: readonly string[];
  handlers: {
    onPointerDown: PointerEventHandler<SVGSVGElement>;
    onPointerMove: PointerEventHandler<SVGSVGElement>;
    onPointerUp: () => void;
    onPointerCancel: () => void;
    onDoubleClick: () => void;
    onKeyDown: KeyboardEventHandler<SVGSVGElement>;
  };
};

type Span = { x: number; w: number };

export function Timeline(props: Props) {
  const { layout, scale, today, look } = props;
  const width = scale.width;
  const ticks = headerTicks(scale, props.view);
  const strip = props.movingId ? stripOf(layout, props.movingId) : null;
  const span = (start: number, end: number): Span => {
    const x = scale.x(start);
    return { x, w: Math.max(scale.x(end + 1) - x, 3) };
  };
  const mark = (id: string) =>
    `${props.flagged.has(id) ? " ksg-flagged" : ""}${props.hitId === id ? " ksg-hit" : ""}${props.selectedId === id ? " ksg-selected" : ""}`;
  const handles = (
    kind: "item" | "kid",
    id: string,
    s: Span,
    y: number,
    h: number,
  ) =>
    props.editable && props.selectedId === id ? (
      <Handles kind={kind} id={id} x={s.x} width={s.w} y={y} height={h} />
    ) : null;
  const bar = (
    b: Bar,
    kind: "item" | "kid",
    container: string,
    y: number,
    h: number,
  ) => {
    const s = span(b.start, b.end);
    return (
      <g key={b.id}>
        <TaskBar
          bar={b}
          kind={kind}
          container={container}
          x={s.x + 1}
          width={Math.max(s.w - 2, 3)}
          y={y}
          height={h}
          today={today}
          workdays={look.workdays(b)}
          fill={look.fill(b)}
          owner={look.owner(b)}
          flagged={props.flagged.has(b.id)}
          selected={props.selectedId === b.id}
        />
        {handles(kind, b.id, s, y, h)}
      </g>
    );
  };

  return (
    <>
      {/* HTML strip so month/year labels stick to the left edge while scrolling. */}
      <div className="ksg-top-ticks" style={{ width }} aria-hidden="true">
        {ticks.top.map((tick) => (
          <div
            key={tick.x}
            className="ksg-top-tick"
            style={{ left: tick.x, width: tick.width }}
          >
            <span>{tick.label}</span>
          </div>
        ))}
      </div>
      <svg
        className={`ksg-timeline${props.editable ? " ksg-editable" : ""}`}
        width={width}
        height={layout.height}
        viewBox={`0 0 ${width} ${layout.height}`}
        role="application"
        aria-label={props.label}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the timeline takes focus for its arrow-key editing
        tabIndex={0}
        {...props.handlers}
      >
        <defs>
          <pattern
            id="ksg-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" className="ksg-hatch-line" />
          </pattern>
        </defs>
        <TimelineGrid
          {...props}
          ticks={ticks}
          width={width}
          height={layout.height}
        />
        {strip && (
          <rect
            className="ksg-drop-target"
            x={0}
            y={strip.y}
            width={width}
            height={strip.h}
          />
        )}

        {layout.groups.map((group) => {
          if (!group.frame) return null;
          const { frame } = group;
          const s = span(frame.start, frame.end);
          return (
            <g key={frame.id}>
              <rect
                className={`ksg-frame${mark(frame.id)}`}
                x={s.x}
                y={group.top + 3}
                width={s.w}
                height={group.bottom - group.top - 3}
                rx={6}
              />
              {props.editable && (
                <Handles
                  kind="frame"
                  id={frame.id}
                  x={s.x}
                  width={s.w}
                  y={group.top + 4}
                  height={20}
                />
              )}
            </g>
          );
        })}

        {layout.boxes.map((box) => {
          const { item } = box;
          const container = box.frame?.id ?? "";
          if (box.lanes === 0)
            return bar(item, "item", container, box.y, box.h);
          const s = span(item.start, item.end);
          const owner = look.owner(item);
          return (
            <g key={item.id}>
              <rect
                className={`ksg-box ksg-box--${look.kind(item.id)}${mark(item.id)}`}
                data-hit="box"
                data-kind="item"
                data-id={item.id}
                data-container={container}
                x={s.x}
                y={box.y}
                width={s.w}
                height={box.h}
                rx={5}
              >
                <title>{item.title}</title>
              </rect>
              <g className="ksg-box-head" pointerEvents="none">
                {owner && (
                  <circle
                    cx={s.x + 8}
                    cy={box.y + BOX_HEAD / 2}
                    r={4}
                    fill={owner}
                  />
                )}
                <text x={s.x + (owner ? 16 : 6)} y={box.y + BOX_HEAD / 2 + 4}>
                  {`${item.title}  ${look.workdays(item)}d`}
                </text>
              </g>
              {handles("item", item.id, s, box.y, BOX_HEAD + 4)}
              {item.kids.map((kid) =>
                bar(kid, "kid", item.id, laneY(box, kid.lane), LANE_HEIGHT - 4),
              )}
            </g>
          );
        })}
      </svg>
    </>
  );
}
