import type { Bar } from "./model.js";

// Stack overlapping bars into the fewest lanes, earliest start first.
export function assignLanes(bars: readonly Bar[]) {
  const laneOf = new Map<string, number>();
  const laneEnds: number[] = [];
  for (const bar of [...bars].sort((a, b) => a.start - b.start)) {
    let lane = laneEnds.findIndex((end) => end < bar.start);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(bar.end);
    } else {
      laneEnds[lane] = bar.end;
    }
    laneOf.set(bar.id, lane);
  }
  return { laneOf, count: Math.max(1, laneEnds.length) };
}
