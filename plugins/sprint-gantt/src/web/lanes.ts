import type { Bar } from "./model.js";

export type Lane = { bar: Bar; lane: number };

// Stack overlapping bars into the fewest lanes, earliest start first.
export function assignLanes(bars: readonly Bar[]): {
  lanes: Lane[];
  count: number;
} {
  const lanes: Lane[] = [];
  const laneEnds: number[] = [];
  for (const bar of [...bars].sort((a, b) => a.start - b.start)) {
    let lane = laneEnds.findIndex((end) => end < bar.start);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(bar.end);
    } else {
      laneEnds[lane] = bar.end;
    }
    lanes.push({ bar, lane });
  }
  return { lanes, count: Math.max(1, laneEnds.length) };
}
