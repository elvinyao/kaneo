import { partsOf } from "../shared/day.js";
import type { Calendar } from "./calendar.js";
import { HEADER_HEIGHT } from "./layout.js";
import type { Scale, Tick, ViewScale } from "./scale.js";

type Props = {
  scale: Scale;
  view: ViewScale;
  ticks: { top: Tick[]; bottom: Tick[] };
  weekdays: readonly string[];
  calendar: Calendar;
  today: number;
  width: number;
  height: number;
};

// Header ticks, day shading and the today line, behind the bars.
export function TimelineGrid({
  scale,
  view,
  ticks,
  weekdays,
  calendar,
  today,
  width,
  height,
}: Props) {
  // A line where hidden days were taken out.
  const shown = new Set(scale.days);
  const body = { y: HEADER_HEIGHT, height: height - HEADER_HEIGHT };
  const todayIndex = scale.days.indexOf(today);
  // The range always holds today; on a hidden day the line sits on the gap.
  const todayX =
    todayIndex >= 0 ? (todayIndex + 0.5) * scale.pxPerDay : scale.x(today);

  return (
    <g pointerEvents="none">
      {view === "day" &&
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
      {scale.hides &&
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
      {ticks.bottom.map((t) => {
        const off = view === "day" && calendar.isOff(t.day);
        return (
          <g key={`b${t.x}`}>
            <line className="ksg-grid" x1={t.x} x2={t.x} y1={22} y2={height} />
            {view === "day" ? (
              <text
                className={`ksg-tick ksg-tick--day${off ? " ksg-tick--off" : ""}`}
                x={t.x + t.width / 2}
                textAnchor="middle"
              >
                <tspan x={t.x + t.width / 2} y={31}>
                  {t.label}
                </tspan>
                <tspan x={t.x + t.width / 2} y={41}>
                  {weekdays[partsOf(t.day).weekday]}
                </tspan>
              </text>
            ) : (
              t.width >= 16 && (
                <text className="ksg-tick" x={t.x + 3} y={37}>
                  {t.label}
                </text>
              )
            )}
          </g>
        );
      })}
      {ticks.top.map((t) => (
        <line
          key={`t${t.x}`}
          className="ksg-grid"
          x1={t.x}
          x2={t.x}
          y1={0}
          y2={22}
        />
      ))}
      <line
        className="ksg-axis"
        x1={0}
        x2={width}
        y1={HEADER_HEIGHT}
        y2={HEADER_HEIGHT}
      />
      <line className="ksg-today" x1={todayX} x2={todayX} y1={0} y2={height} />
    </g>
  );
}
