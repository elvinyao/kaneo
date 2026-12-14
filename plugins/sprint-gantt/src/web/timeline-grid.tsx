import type { Calendar } from "./calendar.js";
import { HEADER_HEIGHT } from "./layout.js";
import { headerTicks, type Scale, type ViewScale } from "./scale.js";

type Props = {
  scale: Scale;
  view: ViewScale;
  calendar: Calendar;
  today: number;
  width: number;
  height: number;
};

// Header ticks, day shading and the today line, behind the bars.
export function TimelineGrid({
  scale,
  view,
  calendar,
  today,
  width,
  height,
}: Props) {
  const ticks = headerTicks(scale, view);
  // A line where hidden days were taken out.
  const shown = new Set(scale.days);
  const body = { y: HEADER_HEIGHT, height: height - HEADER_HEIGHT };
  const todayIndex = scale.days.indexOf(today);
  const first = scale.days[0];
  const last = scale.days.at(-1);
  // On a hidden day the line sits on the gap.
  const todayX =
    todayIndex >= 0
      ? (todayIndex + 0.5) * scale.pxPerDay
      : first !== undefined &&
          last !== undefined &&
          first <= today &&
          today <= last
        ? scale.x(today)
        : null;

  return (
    <g pointerEvents="none">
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
              width={scale.pxPerDay}
              {...body}
            />
          ) : null,
        )}
      {scale.hidesOffDays &&
        scale.days.map((d, i) =>
          i > 0 && !shown.has(d - 1) ? (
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
      {ticks.top.map((t) =>
        t.width >= 40 ? (
          <text
            key={`t${t.x}`}
            className="ksg-tick ksg-tick--top"
            x={t.x + 4}
            y={15}
          >
            {t.label}
          </text>
        ) : null,
      )}
      <line
        className="ksg-axis"
        x1={0}
        x2={width}
        y1={HEADER_HEIGHT}
        y2={HEADER_HEIGHT}
      />
      {todayX !== null && (
        <line
          className="ksg-today"
          x1={todayX}
          x2={todayX}
          y1={0}
          y2={height}
        />
      )}
    </g>
  );
}
