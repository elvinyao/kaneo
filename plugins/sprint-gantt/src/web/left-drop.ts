import type { Place } from "./edit.js";
import {
  BOX_HEAD,
  type Band,
  type Box,
  GROUP_ROW_HEIGHT,
  LANE_HEIGHT,
  type Layout,
  laneY,
} from "./layout.js";

// The task a grip in the left column drags.
export type Dragged = {
  id: string;
  kind: "item" | "kid";
  // A task with sub-tasks stays on top: it never goes in a box.
  hasKids: boolean;
  // For a top-level task: its group and row, to count rows after it leaves.
  frameId: string | null;
  row: number;
};

// Where a drop lands, and what to draw: a line between rows, or the row or
// lane it goes into.
export type LeftDrop = {
  place: Place;
  mark: { line: number } | { top: number; height: number };
};

// The head of a task's row: the whole row for a plain bar, else the strip
// above its box's lanes.
export const headHeight = (band: Band, box: Box | undefined) =>
  box && box.lanes > 0 ? BOX_HEAD + 4 : band.h;

// The rows of the lanes of a box, as the left column lists them.
export const laneRows = (box: Box, lanes: number) =>
  Array.from({ length: lanes }, (_, lane) => ({
    lane,
    top: laneY(box, lane) - 2,
    height: LANE_HEIGHT,
  }));

const EDGE = 6;

// Where a task dragged by its grip lands at height y of the left column.
// Between two rows it goes in between; on the middle of a row, or on a lane
// listed under it, it becomes that task's sub-task.
export function leftDrop(
  layout: Layout,
  y: number,
  dragged: Dragged,
  expanded: (id: string) => boolean,
): LeftDrop | null {
  const canEnter = (id: string) =>
    dragged.kind === "kid" || (!dragged.hasKids && id !== dragged.id);
  for (const group of layout.groups) {
    const frameId = group.frame?.id ?? null;
    // Rows count as the list will be once the task leaves its own row.
    const row = (index: number) =>
      dragged.kind === "item" &&
      dragged.frameId === frameId &&
      index > dragged.row
        ? index - 1
        : index;
    const between = (index: number, line: number): LeftDrop => ({
      place: { frameId, row: row(index) },
      mark: { line },
    });
    if (
      group.frame &&
      group.headY !== null &&
      y >= group.headY &&
      y < group.headY + GROUP_ROW_HEIGHT
    ) {
      const line = group.headY + GROUP_ROW_HEIGHT;
      return between(group.collapsed ? group.frame.rows : 0, line);
    }
    for (const [index, band] of group.bands.entries()) {
      if (y < band.y || y >= band.y + band.h) continue;
      const { item } = band;
      if (!item) return between(index, band.y);
      const box = layout.boxes.find((b) => b.item.id === item.id);
      const head = headHeight(band, box);
      const into = canEnter(item.id);
      if (box && box.lanes > 0 && y >= band.y + head) {
        const lanes = expanded(item.id) ? laneRows(box, item.lanes) : [];
        const lane = lanes.find((l) => y >= l.top && y < l.top + l.height);
        if (lane && into)
          return {
            place: { parentId: item.id, lane: lane.lane },
            mark: { top: lane.top, height: lane.height },
          };
        if (!lane && into && !expanded(item.id) && y < band.y + band.h - EDGE)
          return {
            place: { parentId: item.id, lane: item.lanes },
            mark: { top: band.y, height: band.h },
          };
        return between(index + 1, band.y + band.h);
      }
      if (y < band.y + EDGE || (!into && y < band.y + head / 2))
        return between(index, band.y);
      if (into && y < band.y + head - (box?.lanes ? 0 : EDGE))
        return {
          // A new lane at the bottom of the box: it always has room.
          place: { parentId: item.id, lane: item.kids.length ? item.lanes : 0 },
          mark: { top: band.y, height: head },
        };
      return between(index + 1, band.y + band.h);
    }
  }
  // Between groups (the gap or the divider) or past either end: the nearer
  // of the end of a group and the start of the next, so a drop always lands.
  let nearest: LeftDrop | null = null;
  let distance = Number.POSITIVE_INFINITY;
  for (const group of layout.groups) {
    const frameId = group.frame?.id ?? null;
    const count =
      group.frame && group.collapsed
        ? group.frame.rows
        : group.bands.filter((b) => b.item).length;
    const own = dragged.kind === "item" && dragged.frameId === frameId;
    const first = group.bands[0];
    const ends: [number, LeftDrop][] = [
      [
        group.bottom,
        {
          place: { frameId, row: own ? count - 1 : count },
          mark: { line: group.bottom },
        },
      ],
    ];
    if (first)
      ends.push([
        first.y,
        { place: { frameId, row: 0 }, mark: { line: first.y } },
      ]);
    for (const [line, drop] of ends) {
      if (Math.abs(y - line) < distance) {
        distance = Math.abs(y - line);
        nearest = drop;
      }
    }
  }
  return nearest;
}
