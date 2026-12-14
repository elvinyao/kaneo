import type { PointerEventHandler } from "react";
import type { Calendar } from "./calendar.js";
import { BOX_GRIP, LANE_HEIGHT, type Layout } from "./layout.js";
import type { Scale, ViewScale } from "./scale.js";
import { TaskBar } from "./task-bar.js";
import { TimelineGrid } from "./timeline-grid.js";
import type { Ghost } from "./use-timeline-drag.js";

export type Kind = "theme" | "adhoc" | "other";

type Props = {
  layout: Layout;
  width: number;
  scale: Scale;
  view: ViewScale;
  calendar: Calendar;
  today: number;
  kindOf: (taskId: string) => Kind;
  flagged: ReadonlySet<string>;
  hitId: string | null;
  ghost: Ghost | null;
  editable: boolean;
  handlers: {
    onPointerDown: PointerEventHandler<SVGSVGElement>;
    onPointerMove: PointerEventHandler<SVGSVGElement>;
    onPointerUp: () => void;
    onPointerCancel: () => void;
  };
};

export function Timeline(props: Props) {
  const { layout, scale, today, width } = props;
  const span = (start: number, end: number) => {
    const x = scale.x(start);
    return { x, w: Math.max(scale.x(end + 1) - x, 3) };
  };
  const cls = (base: string, id: string) =>
    `${base}${props.flagged.has(id) ? " ksg-flagged" : ""}${props.hitId === id ? " ksg-hit" : ""}`;

  return (
    <svg
      className={`ksg-timeline${props.editable ? " ksg-editable" : ""}`}
      width={width}
      height={layout.height}
      viewBox={`0 0 ${width} ${layout.height}`}
      role="presentation"
      {...props.handlers}
    >
      <TimelineGrid {...props} height={layout.height} />

      {props.editable &&
        layout.rows.map((row) =>
          row.kind === "blank" ? (
            <rect
              key={`blank-${row.frame?.id ?? "loose"}`}
              className="ksg-blank"
              data-hit="blank"
              data-frame={row.frame?.id ?? ""}
              x={0}
              y={row.y}
              width={width}
              height={row.h}
            />
          ) : null,
        )}

      {layout.frameBoxes.map(({ frame, top, bottom }) => {
        const s = span(frame.start, frame.end);
        return (
          <g key={frame.id}>
            <rect
              className={cls("ksg-frame", frame.id)}
              x={s.x}
              y={top + 3}
              width={s.w}
              height={bottom - top - 3}
              rx={6}
            />
            {props.editable &&
              (["start", "end"] as const).map((mode) => (
                <rect
                  key={mode}
                  className="ksg-handle"
                  data-hit="handle"
                  data-id={frame.id}
                  data-mode={mode}
                  x={(mode === "start" ? s.x : s.x + s.w) - 4}
                  y={top + 7}
                  width={8}
                  height={16}
                  rx={2}
                />
              ))}
          </g>
        );
      })}

      {layout.itemBoxes.map(({ item, frame, top, bottom }) => {
        const s = span(item.start, item.end);
        return (
          <rect
            key={item.id}
            className={cls(
              `ksg-box ksg-box--${props.kindOf(item.id)}`,
              item.id,
            )}
            data-hit="box"
            data-id={item.id}
            data-container={frame?.id ?? ""}
            x={s.x}
            y={top + 3}
            width={s.w}
            height={bottom - top - 6}
            rx={5}
          />
        );
      })}

      {layout.rows.map((row) => {
        if (row.kind === "kid") {
          const k = span(row.kid.start, row.kid.end);
          return (
            <TaskBar
              key={row.kid.id}
              bar={row.kid}
              kind="kid"
              container={row.item.id}
              x={k.x + 1}
              width={Math.max(k.w - 2, 3)}
              y={row.y + 4}
              height={row.h - 8}
              today={today}
              flagged={props.flagged.has(row.kid.id)}
            />
          );
        }
        if (row.kind !== "item" || row.expanded) return null;
        const { item } = row;
        if (item.kids.length === 0) {
          const s = span(item.start, item.end);
          return (
            <TaskBar
              key={item.id}
              bar={item}
              kind="item"
              container={row.frame?.id ?? ""}
              x={s.x + 3}
              width={Math.max(s.w - 6, 2)}
              y={row.y + BOX_GRIP}
              height={LANE_HEIGHT - 2}
              today={today}
              flagged={props.flagged.has(item.id)}
            />
          );
        }
        return row.lanes.map(({ bar: kid, lane }) => {
          const k = span(kid.start, kid.end);
          return (
            <TaskBar
              key={kid.id}
              bar={kid}
              kind="kid"
              container={item.id}
              x={k.x + 1}
              width={Math.max(k.w - 2, 3)}
              y={row.y + BOX_GRIP + lane * LANE_HEIGHT}
              height={LANE_HEIGHT - 4}
              today={today}
              flagged={props.flagged.has(kid.id)}
            />
          );
        });
      })}

      {props.ghost && (
        <rect
          className="ksg-ghost"
          x={span(props.ghost.start, props.ghost.end).x}
          y={props.ghost.top}
          width={span(props.ghost.start, props.ghost.end).w}
          height={props.ghost.height}
          rx={3}
          pointerEvents="none"
        />
      )}
    </svg>
  );
}
