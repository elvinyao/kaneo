import { assignLanes, type Lane } from "./lanes.js";
import type { Bar, Frame, Item, Model } from "./model.js";

export const HEADER_HEIGHT = 44;
export const GROUP_ROW_HEIGHT = 28;
export const LANE_HEIGHT = 20;
// Strip at the top of a period box that moves the whole box.
export const BOX_GRIP = 10;
const KID_ROW_HEIGHT = 26;
const EXPANDED_HEAD = 26;
const MIN_ITEM_HEIGHT = 40;
const BLANK_HEIGHT = 26;
const DIVIDER_HEIGHT = 12;
const GROUP_GAP = 8;

export type Row =
  | { kind: "frame"; frame: Frame; collapsed: boolean; y: number; h: number }
  | { kind: "divider"; y: number; h: number }
  | {
      kind: "item";
      item: Item;
      frame: Frame | null;
      expanded: boolean;
      // Sub-tasks drawn inside a closed row, each in its lane.
      lanes: Lane[];
      // The period box the row draws in; it spans the item's sub-task rows.
      box: ItemBox;
      y: number;
      h: number;
    }
  | { kind: "kid"; kid: Bar; item: Item; box: ItemBox; y: number; h: number }
  | { kind: "blank"; frame: Frame | null; y: number; h: number };

export type FrameBox = { frame: Frame; top: number; bottom: number };
export type ItemBox = {
  item: Item;
  frame: Frame | null;
  top: number;
  bottom: number;
};

type Options = {
  expanded: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  // Empty rows to drag new tasks into; only for people who may create.
  blanks: boolean;
};

export function layoutRows(model: Model, options: Options) {
  const rows: Row[] = [];
  const frameBoxes: FrameBox[] = [];
  const itemBoxes: ItemBox[] = [];
  let y = HEADER_HEIGHT;

  const pushItem = (item: Item, frame: Frame | null) => {
    const box: ItemBox = { item, frame, top: y, bottom: y };
    itemBoxes.push(box);
    const expanded = options.expanded.has(item.id) && item.kids.length > 0;
    if (expanded) {
      rows.push({
        kind: "item",
        item,
        frame,
        expanded,
        lanes: [],
        box,
        y,
        h: EXPANDED_HEAD,
      });
      y += EXPANDED_HEAD;
      for (const kid of item.kids) {
        rows.push({ kind: "kid", kid, item, box, y, h: KID_ROW_HEIGHT });
        y += KID_ROW_HEIGHT;
      }
      y += 4;
    } else {
      const { lanes: kidLanes, count } = assignLanes(item.kids);
      const lanes = item.kids.length > 0 ? count : 1;
      const h = Math.max(MIN_ITEM_HEIGHT, BOX_GRIP + lanes * LANE_HEIGHT + 8);
      rows.push({
        kind: "item",
        item,
        frame,
        expanded,
        lanes: kidLanes,
        box,
        y,
        h,
      });
      y += h;
    }
    box.bottom = y;
  };
  const pushBlank = (frame: Frame | null) => {
    if (!options.blanks) return;
    rows.push({ kind: "blank", frame, y, h: BLANK_HEIGHT });
    y += BLANK_HEIGHT;
  };

  for (const frame of model.frames) {
    const top = y;
    const collapsed = options.collapsed.has(frame.id);
    rows.push({ kind: "frame", frame, collapsed, y, h: GROUP_ROW_HEIGHT });
    y += GROUP_ROW_HEIGHT;
    if (!collapsed) {
      for (const item of frame.items) pushItem(item, frame);
      pushBlank(frame);
    }
    frameBoxes.push({ frame, top, bottom: y });
    y += GROUP_GAP;
  }
  if (model.frames.length > 0 && (model.loose.length > 0 || options.blanks)) {
    rows.push({ kind: "divider", y, h: DIVIDER_HEIGHT });
    y += DIVIDER_HEIGHT;
  }
  for (const item of model.loose) pushItem(item, null);
  pushBlank(null);
  return { rows, frameBoxes, itemBoxes, height: y + GROUP_GAP };
}

export type Layout = ReturnType<typeof layoutRows>;
