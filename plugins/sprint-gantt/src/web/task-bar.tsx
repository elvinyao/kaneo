import { shortLabel } from "../shared/day.js";
import type { Bar } from "./model.js";

type Props = {
  bar: Bar;
  kind: "item" | "kid";
  // What holds the bar in: the parent of a sub-task, the Sprint of an item.
  container: string;
  x: number;
  width: number;
  y: number;
  height: number;
  today: number;
  workdays: number;
  fill: string;
  // The assignee's colour, drawn as a thick line at the start.
  owner: string | null;
  flagged: boolean;
  selected: boolean;
};

const fit = (text: string, width: number) => {
  const chars = Math.floor(width / 11);
  return chars >= 2 ? text.slice(0, chars) : "";
};

// A task's name, dates, 工数 and assignee, shown when the pointer rests on it.
export const summaryOf = (bar: Bar, workdays: number) =>
  [
    bar.title,
    `${shortLabel(bar.start)}–${shortLabel(bar.end)}`,
    `${workdays}d`,
    bar.assigneeName,
  ]
    .filter(Boolean)
    .join("  ");

// A task's state, drawn over its 作業 colour: done fades, canceled is
// hatched, and an open task past its end gets a red outline.
export const stateOf = (bar: Bar, today: number) =>
  bar.status === "done" || bar.status === "canceled"
    ? bar.status
    : bar.end < today
      ? "late"
      : "open";

export function TaskBar(props: Props) {
  const { bar, x, width, y, height } = props;
  const days = `${props.workdays}d`;
  const showDays = width >= 64;
  return (
    <g
      className={`ksg-bar ksg-bar--${stateOf(bar, props.today)}${props.flagged ? " ksg-flagged" : ""}${props.selected ? " ksg-selected" : ""}`}
    >
      <rect
        className="ksg-bar-body"
        data-hit="bar"
        data-kind={props.kind}
        data-id={bar.id}
        data-container={props.container}
        x={x}
        y={y}
        width={width}
        height={height}
        rx={3}
        fill={props.fill}
      >
        <title>{summaryOf(bar, props.workdays)}</title>
      </rect>
      {bar.status === "canceled" && (
        <rect
          className="ksg-hatch"
          x={x}
          y={y}
          width={width}
          height={height}
          rx={3}
          pointerEvents="none"
        />
      )}
      {props.owner && (
        <rect
          className="ksg-owner"
          x={x}
          y={y}
          width={Math.min(4, width)}
          height={height}
          fill={props.owner}
          pointerEvents="none"
        />
      )}
      <text x={x + 7} y={y + height / 2 + 4} pointerEvents="none">
        {fit(bar.title, width - (showDays ? 34 : 10))}
      </text>
      {showDays && (
        <text
          className="ksg-bar-days"
          x={x + width - 4}
          y={y + height / 2 + 4}
          textAnchor="end"
          pointerEvents="none"
        >
          {days}
        </text>
      )}
    </g>
  );
}
