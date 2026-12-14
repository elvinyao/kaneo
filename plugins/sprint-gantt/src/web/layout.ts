import { assignLanes } from "./lanes.js";
import type { Frame, Item, Model } from "./model.js";

export const HEADER_HEIGHT = 44;
export const GROUP_ROW_HEIGHT = 30;
export const LANE_HEIGHT = 20;
const ITEM_PADDING = 12;
const MIN_ITEM_HEIGHT = 44;

export type Row =
  | { kind: "frame"; frame: Frame; y: number; h: number }
  | { kind: "outside"; y: number; h: number }
  | {
      kind: "item";
      item: Item;
      frame: Frame | null;
      laneOf: Map<string, number>;
      y: number;
      h: number;
    };

export type FrameBox = { frame: Frame; top: number; bottom: number };

export function layoutRows(model: Model) {
  const rows: Row[] = [];
  const frameBoxes: FrameBox[] = [];
  let y = HEADER_HEIGHT;
  const pushItem = (item: Item, frame: Frame | null) => {
    const { laneOf, count } = assignLanes(item.kids);
    const h = Math.max(MIN_ITEM_HEIGHT, ITEM_PADDING + count * LANE_HEIGHT);
    rows.push({ kind: "item", item, frame, laneOf, y, h });
    y += h;
  };
  for (const frame of model.frames) {
    const top = y;
    rows.push({ kind: "frame", frame, y, h: GROUP_ROW_HEIGHT });
    y += GROUP_ROW_HEIGHT;
    for (const item of frame.items) pushItem(item, frame);
    frameBoxes.push({ frame, top, bottom: y });
    y += 8;
  }
  if (model.loose.length > 0) {
    rows.push({ kind: "outside", y, h: GROUP_ROW_HEIGHT });
    y += GROUP_ROW_HEIGHT;
    for (const item of model.loose) pushItem(item, null);
  }
  return { rows, frameBoxes, height: y + 8 };
}
