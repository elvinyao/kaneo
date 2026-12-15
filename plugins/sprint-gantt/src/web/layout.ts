import type { Frame, Item, Model } from "./model.js";

export const HEADER_HEIGHT = 44;
export const GROUP_ROW_HEIGHT = 28;
// A row holding only plain bars.
export const ROW_HEIGHT = 32;
export const BAR_HEIGHT = 20;
// The top strip of a period box: owner dot, name and 工数. Dragging it (or
// any empty part of the box) moves the whole box.
export const BOX_HEAD = 18;
export const LANE_HEIGHT = 24;
const DIVIDER_HEIGHT = 12;
const GROUP_GAP = 8;

// One row of a Sprint (or of the tasks below every Sprint): one task, or
// none for the empty row at the bottom.
export type Band = { y: number; h: number; item: Item | null };

export type Group = {
  frame: Frame | null;
  collapsed: boolean;
  // The Sprint's own header row; none for the tasks below every Sprint.
  headY: number | null;
  bands: Band[];
  top: number;
  bottom: number;
};

// Where an item is drawn: a period box when it has sub-tasks, else a bar.
export type Box = {
  item: Item;
  frame: Frame | null;
  y: number;
  h: number;
  // Lanes drawn, one more than used while a sub-task is dragged in it.
  lanes: number;
};

export type Extras = {
  // An empty row at the bottom of every group, to drag an item into. Always
  // there for people who may edit, so nothing moves when a drag starts.
  row: boolean;
  // An empty lane at the bottom of this item's box, to drag a sub-task into.
  laneOf: string | null;
};
export const NO_EXTRAS: Extras = { row: false, laneOf: null };

const boxHeight = (lanes: number) => BOX_HEAD + lanes * LANE_HEIGHT + 4;

export function layoutRows(
  model: Model,
  collapsed: ReadonlySet<string>,
  extras: Extras = NO_EXTRAS,
) {
  const groups: Group[] = [];
  const boxes: Box[] = [];
  let y = HEADER_HEIGHT;

  const pushBands = (group: Group, items: Item[], rows: number) => {
    const count = rows + (extras.row ? 1 : 0);
    for (let row = 0; row < count; row++) {
      const item = items.find((i) => i.row === row) ?? null;
      const lanes = !item?.kids.length
        ? 0
        : item.lanes + (extras.laneOf === item.id ? 1 : 0);
      const h = lanes ? boxHeight(lanes) + 6 : ROW_HEIGHT;
      if (item) {
        boxes.push(
          lanes
            ? { item, frame: group.frame, y: y + 3, h: boxHeight(lanes), lanes }
            : {
                item,
                frame: group.frame,
                y: y + (ROW_HEIGHT - BAR_HEIGHT) / 2,
                h: BAR_HEIGHT,
                lanes: 0,
              },
        );
      }
      group.bands.push({ y, h, item });
      y += h;
    }
  };

  for (const frame of model.frames) {
    const group: Group = {
      frame,
      collapsed: collapsed.has(frame.id),
      headY: y,
      bands: [],
      top: y,
      bottom: y,
    };
    y += GROUP_ROW_HEIGHT;
    if (!group.collapsed) pushBands(group, frame.items, frame.rows);
    group.bottom = y;
    groups.push(group);
    y += GROUP_GAP;
  }
  const looseShown = model.loose.length > 0 || extras.row;
  if (model.frames.length > 0 && looseShown) y += DIVIDER_HEIGHT;
  const dividerY = y - DIVIDER_HEIGHT / 2;
  if (looseShown) {
    const group: Group = {
      frame: null,
      collapsed: false,
      headY: null,
      bands: [],
      top: y,
      bottom: y,
    };
    pushBands(group, model.loose, model.looseRows);
    group.bottom = y;
    groups.push(group);
  }
  return {
    groups,
    boxes,
    divider: model.frames.length > 0 && looseShown ? dividerY : null,
    height: y + GROUP_GAP,
  };
}

export type Layout = ReturnType<typeof layoutRows>;

// The sub-task bar of a lane in a box.
export const laneY = (box: Box, lane: number) =>
  box.y + BOX_HEAD + lane * LANE_HEIGHT + 2;

// The Sprint and row under a point; null over a header or a folded Sprint.
export function rowAt(layout: Layout, y: number) {
  for (const group of layout.groups) {
    const index = group.bands.findIndex((b) => b.y <= y && y < b.y + b.h);
    if (index >= 0) return { frameId: group.frame?.id ?? null, row: index };
  }
  // Below everything: the last row of the last group.
  const last = layout.groups.at(-1);
  const band = last?.bands.at(-1);
  return last && band && y >= band.y + band.h
    ? { frameId: last.frame?.id ?? null, row: last.bands.length - 1 }
    : null;
}

// The box whose lanes are under a point, if any.
export const boxAt = (layout: Layout, y: number) =>
  layout.boxes.find(
    (b) => b.lanes > 0 && b.y + BOX_HEAD <= y && y < b.y + b.h,
  ) ?? null;

// The lane of a box under a point, kept inside the box.
export function laneAt(box: Box, y: number) {
  const lane = Math.floor((y - box.y - BOX_HEAD) / LANE_HEIGHT);
  return Math.min(Math.max(lane, 0), Math.max(box.lanes - 1, 0));
}
