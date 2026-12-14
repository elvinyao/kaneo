import { shortLabel } from "../shared/day.js";
import { initials } from "./initials.js";
import type { Bar } from "./model.js";

type Props = {
  bar: Bar;
  kind: "item" | "kid";
  // What holds the bar in: the parent of a sub-task, the Sprint of a row.
  container: string;
  x: number;
  width: number;
  y: number;
  height: number;
  today: number;
  flagged: boolean;
};

const fit = (text: string, width: number) => {
  const chars = Math.floor(width / 12);
  return chars >= 2 ? text.slice(0, chars) : "";
};

export function TaskBar({
  bar,
  kind,
  container,
  x,
  width,
  y,
  height,
  today,
  flagged,
}: Props) {
  const late =
    bar.status !== "done" && bar.status !== "canceled" && bar.end < today;
  const mark = width >= 48 ? initials(bar.assigneeName) : "";
  const r = height / 2 - 2;
  return (
    <g
      className={`ksg-bar ksg-bar--${late ? "late" : bar.status}${flagged ? " ksg-flagged" : ""}`}
    >
      <rect
        data-hit="bar"
        data-kind={kind}
        data-id={bar.id}
        data-container={container}
        x={x}
        y={y}
        width={width}
        height={height}
        rx={3}
      >
        <title>
          {[
            bar.title,
            `${shortLabel(bar.start)}–${shortLabel(bar.end)}`,
            bar.assigneeName,
          ]
            .filter(Boolean)
            .join("  ")}
        </title>
      </rect>
      <text x={x + 5} y={y + height / 2 + 4} pointerEvents="none">
        {fit(bar.title, width - (mark ? 2 * r + 12 : 8))}
      </text>
      {mark && (
        <g pointerEvents="none">
          <circle
            className="ksg-avatar"
            cx={x + width - r - 3}
            cy={y + height / 2}
            r={r}
          />
          <text
            className="ksg-avatar-text"
            x={x + width - r - 3}
            y={y + height / 2 + 3.5}
            textAnchor="middle"
          >
            {mark}
          </text>
        </g>
      )}
    </g>
  );
}
