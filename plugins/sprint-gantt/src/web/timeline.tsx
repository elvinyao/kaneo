import type { Calendar } from "./calendar.js";
import { shortLabel } from "./day.js";
import {
  HEADER_HEIGHT,
  LANE_HEIGHT,
  type FrameBox,
  type Row,
} from "./layout.js";
import type { Bar } from "./model.js";
import { headerTicks, type Scale, type ViewScale } from "./scale.js";

type Props = {
  rows: Row[];
  frameBoxes: FrameBox[];
  height: number;
  width: number;
  scale: Scale;
  view: ViewScale;
  calendar: Calendar;
  today: number;
  kindOf: (taskId: string) => "theme" | "adhoc" | "other";
  flagged: Set<string>;
  hitId: string | null;
  canEdit: boolean;
  todayLabel: string;
};

const fit = (text: string, width: number) => {
  const chars = Math.floor((width - 10) / 12);
  return chars >= 2 ? text.slice(0, chars) : "";
};

function barClass(bar: Bar, today: number, flagged: Set<string>) {
  const late = bar.status !== "done" && bar.end < today;
  return [
    "ksg-bar",
    `ksg-bar--${late ? "late" : bar.status}`,
    flagged.has(bar.id) ? "ksg-flagged" : "",
  ].join(" ");
}

export function Timeline(props: Props) {
  const { scale, view, calendar, today, rows, frameBoxes, height, width } =
    props;
  const span = (start: number, end: number) => {
    const x1 = scale.x(start);
    return { x: x1, w: Math.max(scale.x(end + 1) - x1, 3) };
  };
  const ticks = headerTicks(scale, view);
  // On a hidden day (weekend with off days hidden) the line sits on the gap.
  const todayIndex = scale.days.indexOf(today);
  const first = scale.days[0];
  const last = scale.days.at(-1);
  const todayX =
    todayIndex >= 0
      ? todayIndex * scale.pxPerDay + scale.pxPerDay / 2
      : first !== undefined &&
          last !== undefined &&
          first <= today &&
          today <= last
        ? scale.x(today)
        : null;

  return (
    <svg
      className="ksg-timeline"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
    >
      {view === "day" &&
        !scale.hidesOffDays &&
        scale.days.map((d, i) =>
          calendar.isOff(d) ? (
            <rect
              key={d}
              className={
                calendar.holidayName(d) ? "ksg-holiday" : "ksg-weekend"
              }
              x={i * scale.pxPerDay}
              y={HEADER_HEIGHT}
              width={scale.pxPerDay}
              height={height - HEADER_HEIGHT}
            >
              <title>{calendar.holidayName(d) ?? ""}</title>
            </rect>
          ) : null,
        )}
      {scale.hidesOffDays &&
        scale.days.map((d, i) =>
          i > 0 && d - (scale.days[i - 1] ?? d) > 1 ? (
            <line
              key={d}
              className="ksg-gap"
              x1={i * scale.pxPerDay}
              x2={i * scale.pxPerDay}
              y1={HEADER_HEIGHT}
              y2={height}
            />
          ) : null,
        )}
      {ticks.bottom.map((t) => (
        <g key={`b${t.x}`}>
          <line className="ksg-grid" x1={t.x} x2={t.x} y1={22} y2={height} />
          {t.width >= 16 && (
            <text className="ksg-tick" x={t.x + 3} y={37}>
              {t.label}
            </text>
          )}
        </g>
      ))}
      {ticks.top.map((t) => (
        <text
          key={`t${t.x}`}
          className="ksg-tick ksg-tick--top"
          x={t.x + 4}
          y={15}
        >
          {t.width >= 40 ? t.label : ""}
        </text>
      ))}
      <line
        className="ksg-axis"
        x1={0}
        x2={width}
        y1={HEADER_HEIGHT}
        y2={HEADER_HEIGHT}
      />

      {frameBoxes.map(({ frame, top, bottom }) => {
        const s = span(frame.start, frame.end);
        const hit = props.hitId === frame.id;
        return (
          <g key={frame.id}>
            <rect
              className={`ksg-frame${hit ? " ksg-hit" : ""}`}
              x={s.x}
              y={top + 4}
              width={s.w}
              height={bottom - top - 4}
              rx={6}
            />
            <text className="ksg-frame-label" x={s.x + 10} y={top + 20}>
              {`${frame.name}  ${shortLabel(frame.start)} – ${shortLabel(frame.end)}`}
            </text>
            {props.canEdit &&
              (["start", "end"] as const).map((mode) => (
                <rect
                  key={mode}
                  className="ksg-handle"
                  data-kind="frame"
                  data-id={frame.id}
                  data-mode={mode}
                  x={(mode === "start" ? s.x : s.x + s.w) - 4}
                  y={top + 10}
                  width={8}
                  height={16}
                  rx={2}
                />
              ))}
          </g>
        );
      })}

      {rows.map((row) => {
        if (row.kind !== "item") return null;
        const { item } = row;
        const s = span(item.start, item.end);
        const hit = props.hitId === item.id;
        return (
          <g key={item.id}>
            <rect
              className={`ksg-box ksg-box--${props.kindOf(item.id)}${
                props.flagged.has(item.id) ? " ksg-flagged" : ""
              }${hit ? " ksg-hit" : ""}`}
              data-kind="item"
              data-id={item.id}
              x={s.x}
              y={row.y + 4}
              width={s.w}
              height={row.h - 8}
              rx={5}
            >
              <title>{`${item.title}  ${shortLabel(item.start)} – ${shortLabel(item.end)}`}</title>
            </rect>
            {item.kids.length === 0 && (
              <g
                className={barClass(item, today, props.flagged)}
                pointerEvents="none"
              >
                <rect
                  x={s.x + 3}
                  y={row.y + 10}
                  width={Math.max(s.w - 6, 2)}
                  height={row.h - 20}
                  rx={3}
                />
                <text x={s.x + 8} y={row.y + row.h / 2 + 4}>
                  {fit(item.title, s.w)}
                </text>
              </g>
            )}
            {item.kids.map((kid) => {
              const k = span(kid.start, kid.end);
              const y = row.y + 8 + (row.laneOf.get(kid.id) ?? 0) * LANE_HEIGHT;
              return (
                <g key={kid.id} className={barClass(kid, today, props.flagged)}>
                  <rect
                    data-kind="kid"
                    data-id={kid.id}
                    x={k.x + 1}
                    y={y}
                    width={Math.max(k.w - 2, 3)}
                    height={16}
                    rx={3}
                  >
                    <title>{`${kid.title}  ${shortLabel(kid.start)} – ${shortLabel(kid.end)}${
                      kid.assigneeName ? `  ${kid.assigneeName}` : ""
                    }`}</title>
                  </rect>
                  <text x={k.x + 6} y={y + 12} pointerEvents="none">
                    {fit(kid.title, k.w)}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}

      {todayX !== null && (
        <g pointerEvents="none">
          <line
            className="ksg-today"
            x1={todayX}
            x2={todayX}
            y1={22}
            y2={height}
          />
          <text className="ksg-today-label" x={todayX + 3} y={30}>
            {props.todayLabel}
          </text>
        </g>
      )}
    </svg>
  );
}
