// Small models for unit tests, with row and lane counts worked out.
import type { Bar, Frame, Item, Kid, Model } from "./model.js";

export const bar = (
  id: string,
  start: number,
  end: number,
  more: Partial<Bar> = {},
): Bar => ({
  id,
  title: id,
  start,
  end,
  status: "todo",
  assigneeId: null,
  assigneeName: null,
  work: null,
  ...more,
});

export const kid = (
  id: string,
  start: number,
  end: number,
  lane = 0,
  more: Partial<Bar> = {},
): Kid => ({ ...bar(id, start, end, more), lane });

export const item = (
  id: string,
  start: number,
  end: number,
  {
    row = 0,
    kids = [],
    ...more
  }: Partial<Bar> & { row?: number; kids?: Kid[] } = {},
): Item => ({
  ...bar(id, start, end, more),
  row,
  kids,
  lanes: Math.max(1, ...kids.map((k) => k.lane + 1)),
});

const rows = (items: Item[]) => Math.max(0, ...items.map((i) => i.row + 1));

export const frame = (
  id: string,
  start: number,
  end: number,
  items: Item[] = [],
): Frame => ({ id, name: id, start, end, items, rows: rows(items) });

export const model = (frames: Frame[], loose: Item[] = []): Model => ({
  frames,
  loose,
  looseRows: rows(loose),
  undated: 0,
});
